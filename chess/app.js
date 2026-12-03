/* =====================================================================
   Standard Chess & Tactical Analysis System — app.js
   Global: App — main controller (menu, modals, board, drag-and-drop,
   0.2s piece animation, game flow, collapsible analysis, review,
   puzzles, archive, settings, i18n re-rendering).
   Depends on: Chess (chess.js 0.10.3), I18N, YoRHaAudio, YStorage, Bots,
               PUZZLES / PUZZLE_CATEGORIES, Engine
   ===================================================================== */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const FILES = 'abcdefgh';
  const T = (k, p) => I18N.t(k, p);
  const sideName = (c) => T(c === 'w' ? 'ui.whiteSide' : 'ui.blackSide');
  const PIECE_GLYPH = { p: '♟\uFE0E', n: '♞\uFE0E', b: '♝\uFE0E', r: '♜\uFE0E', q: '♛\uFE0E', k: '♚\uFE0E' };
  const ARROW_COLORS = { cyan: '#2B8C84', green: '#4E7A45', red: '#B83A2D', orange: '#C9772B' };
  const USER_ANNOT_COLORS = { yellow: '#C99A2E', green: '#4E7A45', red: '#B83A2D', blue: '#3A6EA5' };
  const CLS_COLORS = {
    brilliant: '#2B8C84', best: '#4E7A45', great: '#4A6A8A', book: '#8A6E4B', good: '#6E7350',
    inaccuracy: '#B88A2D', mistake: '#C9772B', blunder: '#B83A2D'
  };

  /* ------------------------------------------------------------------
     Chess Piece SVG Set (viewBox 0 0 45 45)
     ------------------------------------------------------------------ */
  const PIECE_PATHS = {
    p: '<circle cx="22.5" cy="12" r="5.5"/><path d="M18 18 L27 18 L25.5 22 L19.5 22 Z"/><path d="M19.5 22 L25.5 22 L29.5 34 L15.5 34 Z"/><rect x="12" y="34" width="21" height="5"/>',
    r: '<path d="M12 17 L12 8 L16.5 8 L16.5 11.5 L20.5 11.5 L20.5 8 L24.5 8 L24.5 11.5 L28.5 11.5 L28.5 8 L33 8 L33 17 Z"/><path d="M14.5 17 L30.5 17 L31.5 34 L13.5 34 Z"/><rect x="11" y="34" width="23" height="5"/><path d="M15 22 L30 22 M15 29 L30.5 29" fill="none" stroke-width="1.2"/>',
    n: '<path d="M13 34 L17 26 L22.5 22 L21.5 19.5 L15 24.5 L11 22.5 L11 18.5 L18 11 L18 6.5 L21 9 L24 6.5 L31 13.5 L33.5 22 L31.5 34 Z"/><rect x="11" y="34" width="23" height="5"/><rect x="18.5" y="13.5" width="2.5" height="2.5" fill="currentColor" stroke="none"/><path d="M26 12 L29.5 22.5 L28 34" fill="none" stroke-width="1.2"/>',
    b: '<circle cx="22.5" cy="5.5" r="2.3"/><path d="M22.5 8 L29 15.5 L26 22 L19 22 L16 15.5 Z"/><path d="M19 22 L26 22 L29.5 34 L15.5 34 Z"/><rect x="11" y="34" width="23" height="5"/><path d="M24.8 11.5 L21 17.5 M18 27 L27 27" fill="none" stroke-width="1.2"/>',
    q: '<path d="M14 34 L10.5 14.5 L17 24.5 L16.5 10.5 L21 23 L22.5 8.5 L24 23 L28.5 10.5 L28 24.5 L34.5 14.5 L31 34 Z"/><circle cx="10.5" cy="13" r="2"/><circle cx="16.5" cy="9" r="2"/><circle cx="22.5" cy="7" r="2"/><circle cx="28.5" cy="9" r="2"/><circle cx="34.5" cy="13" r="2"/><rect x="11" y="34" width="23" height="5"/><path d="M14.5 29 L30.5 29" fill="none" stroke-width="1.2"/>',
    k: '<rect x="21" y="3" width="3" height="12"/><rect x="17.5" y="6.5" width="10" height="3"/><path d="M14 34 L12 21 L22.5 16 L33 21 L31 34 Z"/><rect x="11" y="34" width="23" height="5"/><path d="M13.5 27 L31.5 27 M22.5 16 L22.5 34" fill="none" stroke-width="1.2"/>'
  };
  function pieceSVG(color, type) {
    const fill = color === 'w' ? '#EFECE6' : '#3B3831';
    const stroke = color === 'w' ? '#3B3831' : '#CEC8B0';
    return '<svg viewBox="0 0 45 45" xmlns="http://www.w3.org/2000/svg">' +
      '<g color="' + stroke + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.5" stroke-linejoin="miter">' +
      PIECE_PATHS[type] + '</g></svg>';
  }

  /* ------------------------------------------------------------------
     State
     ------------------------------------------------------------------ */
  const S = {
    view: 'menu',            // 'menu' | 'game'
    mode: 'idle',            // 'idle' | 'bot' | 'pvp' | 'puzzle' | 'review'
    chess: new Chess(),
    startFen: Engine.START_FEN,
    orientation: 'w',
    playerColor: 'w',
    bot: null,
    white: null, black: null,
    history: [],
    liveEval: false,
    annotMode: false,
    annotColor: 'yellow',
    timeControl: 'none',
    clock: { enabled: false, w: 0, b: 0, inc: 0, last: 0, timer: null },
    paused: false,
    gameOver: false, result: null, termination: null,
    selected: null, legal: [],
    arrows: [],
    userAnnot: { arrows: [], highlights: [] },
    viewFen: null,           // when set, board shows this FEN (preview / review)
    coach: { entry: null, optimalShown: false },
    review: { active: false, index: 0, fens: [], ready: false, token: 0, summary: null },
    puzzle: null,
    moveToken: 0,
    matchId: null,
    matchTimestamp: null,
    matchTitle: null,
    matchFavorite: false,
    online: { active: false, roomId: null, inviteUrl: null, opponentConnected: false, gameSeq: 0, rematchPending: false },
    setup: { mode: 'bot', botId: 'cadet', color: 'w', onlineColor: 'w', onlineTab: 'create', pvpTopColor: 'w', pvpP2Name: '' },
    statusFn: null, statusAlert: false,
    coachFn: null,
    goFn: null,
    botLineFn: null, lastBotMood: null,
    puzzleFilter: 'all',
    pendingAnims: []         // [{ from, to }] queued for 0.2s slide animation
  };

  const els = {};
  let squares = {};
  let drag = null;
  let annotDrag = null;
  const annotPathCache = new Map();
  let lastAnnotRenderSig = '';
  let annotHold = null;
  let annotHoldSuppressUntil = 0;
  let promoResolve = null;
  let confirmResolve = null;
  let matchNameResolve = null;
  let pauseHoldRaf = null;
  let pauseHoldStart = 0;

  /* ------------------------------------------------------------------
     Utils & Screen Navigation
     ------------------------------------------------------------------ */
  let toastTimer = null;
  function toast(msg, alert) {
    const t = els.toast;
    if (!t) return;
    t.textContent = msg;
    t.classList.toggle('alert', !!alert);
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
  }
  function sound(name) { try { YoRHaAudio.play(name); } catch (e) { /* */ } }
  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  function askConfirm(msg) {
    return new Promise(resolve => {
      if (confirmResolve) {
        const prev = confirmResolve;
        confirmResolve = null;
        prev(false);
      }
      confirmResolve = resolve;
      const txt = $('confirm-text');
      if (txt) txt.textContent = msg;
      const yesBtn = $('btn-confirm-yes');
      const noBtn = $('btn-confirm-no');
      const finish = (ans) => {
        const r = confirmResolve;
        confirmResolve = null;
        closeModal('modal-confirm');
        if (r) r(ans);
      };
      if (yesBtn) yesBtn.onclick = () => { sound('confirm'); finish(true); };
      if (noBtn) noBtn.onclick = () => { sound('cancel'); finish(false); };
      openModal('modal-confirm');
    });
  }

  function askMatchName(titleKey, defaultValue) {
    return new Promise(resolve => {
      if (matchNameResolve) {
        const prev = matchNameResolve;
        matchNameResolve = null;
        prev(null);
      }
      matchNameResolve = resolve;
      const titleEl = $('match-name-title');
      if (titleEl) titleEl.textContent = T(titleKey || 'archive.saveTitle');
      const inp = $('match-name-input');
      if (inp) inp.value = String(defaultValue || '');
      const okBtn = $('btn-match-name-confirm');
      const cancelBtn = $('btn-match-name-cancel');
      const finish = (val) => {
        const r = matchNameResolve;
        matchNameResolve = null;
        closeModal('modal-match-name');
        if (r) r(val);
      };
      if (okBtn) okBtn.onclick = () => {
        sound('confirm');
        finish(inp ? inp.value : String(defaultValue || ''));
      };
      if (cancelBtn) cancelBtn.onclick = () => {
        sound('cancel');
        finish(null);
      };
      if (inp) {
        inp.onkeydown = (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            sound('confirm');
            finish(inp.value);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            sound('cancel');
            finish(null);
          }
        };
      }
      openModal('modal-match-name');
      if (inp) {
        setTimeout(() => { try { inp.focus(); inp.select(); } catch (x) { /* */ } }, 15);
      }
    });
  }

  function isMobilePauseMode() {
    return window.matchMedia('(max-width: 1080px), (hover: none) and (pointer: coarse)').matches;
  }

  function openMobileDrawer() {
    if (els.mobileDrawer) els.mobileDrawer.classList.add('open');
    if (els.mobileDrawerBackdrop) els.mobileDrawerBackdrop.classList.add('open');
    sound('open');
  }

  function closeMobileDrawer() {
    if (els.mobileDrawer) els.mobileDrawer.classList.remove('open');
    if (els.mobileDrawerBackdrop) els.mobileDrawerBackdrop.classList.remove('open');
  }

  function checkPausedBlock() {
    if (!S.paused) return false;
    toast(T('alert.pausedNA'), true);
    sound('error');
    return true;
  }

  function cancelPauseHold() {
    if (pauseHoldRaf) {
      cancelAnimationFrame(pauseHoldRaf);
      pauseHoldRaf = null;
    }
    pauseHoldStart = 0;
    if (els.pauseHoldFill) els.pauseHoldFill.style.width = '0%';
  }

  function clearPauseCover() {
    cancelPauseHold();
    S.paused = false;
    if (els.pauseCover) {
      els.pauseCover.classList.remove('active');
      els.pauseCover.setAttribute('aria-hidden', 'true');
    }
  }

  function pauseGame() {
    if (S.paused || S.gameOver || S.review.active || ['bot', 'pvp', 'puzzle'].indexOf(S.mode) < 0) return;
    if (drag || annotDrag) onPointerCancel();
    if (S.annotMode) {
      S.annotMode = false;
      syncAnnotToggleUI();
    }
    clearUserAnnotations();
    if (S.clock.enabled && S.clock.timer) {
      const now = Date.now();
      const turn = S.chess.turn();
      S.clock[turn] = Math.max(0, S.clock[turn] - (now - S.clock.last));
      S.clock.last = now;
    }
    stopClock();
    S.paused = true;
    cancelPauseHold();
    if (els.pauseHoldText) {
      els.pauseHoldText.textContent = T(isMobilePauseMode() ? 'pause.hold' : 'pause.click');
    }
    if (els.pauseCover) {
      els.pauseCover.classList.add('active');
      els.pauseCover.setAttribute('aria-hidden', 'false');
    }
    renderPlayers();
    sound('select');
  }

  function resumeGame() {
    if (!S.paused) return;
    clearPauseCover();
    sound('confirm');
    startClock();
    renderPlayers();
  }

  function startPauseHold(e) {
    if (!S.paused) return;
    if (e && e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    if (!isMobilePauseMode()) {
      if (e) e.preventDefault();
      resumeGame();
      return;
    }
    if (e) e.preventDefault();
    cancelPauseHold();
    pauseHoldStart = performance.now();
    const tick = (now) => {
      if (!S.paused || !pauseHoldStart) return;
      const elapsed = now - pauseHoldStart;
      const pct = Math.min(100, (elapsed / 3000) * 100);
      if (els.pauseHoldFill) els.pauseHoldFill.style.width = pct.toFixed(1) + '%';
      if (elapsed >= 3000) {
        resumeGame();
        return;
      }
      pauseHoldRaf = requestAnimationFrame(tick);
    };
    pauseHoldRaf = requestAnimationFrame(tick);
  }

  function disconnectOnlineSession() {
    if (window.OnlineClient && S.online.active) {
      OnlineClient.leaveRoom(false);
    }
    S.online = { active: false, roomId: null, inviteUrl: null, opponentConnected: false, gameSeq: 0, rematchPending: false };
    syncOnlineBanner();
  }

  function syncOnlineBanner() {
    const pane = els.paneOnline;
    if (!pane) return;
    const show = !!S.online.active;
    pane.classList.toggle('hidden', !show);
    if (!show) return;
    if (els.onlineStatusDot) {
      els.onlineStatusDot.classList.toggle('connected', !!S.online.opponentConnected);
      els.onlineStatusDot.classList.toggle('offline', !S.online.opponentConnected);
    }
    if (els.onlineRoomLabel) {
      els.onlineRoomLabel.textContent = S.online.opponentConnected
        ? T('online.badgeConnected', { room: S.online.roomId || '' })
        : T('online.badgeOffline');
    }
  }

  async function showMenuScreen(force) {
    if (!force && S.online.active) {
      if (!(await askConfirm(T('online.leaveConfirm')))) return false;
      disconnectOnlineSession();
    } else if (!force && S.history.length && !S.gameOver && ['bot', 'pvp'].indexOf(S.mode) >= 0) {
      if (!(await askConfirm(T('alert.confirmNew')))) return false;
    } else if (S.online.active) {
      disconnectOnlineSession();
    }
    closeMobileDrawer();
    clearPauseCover();
    if (S.annotMode) { S.annotMode = false; syncAnnotToggleUI(); }
    clearUserAnnotations();
    S.moveToken++;
    S.review.token++;
    if (S.review.active) exitReview();
    stopClock();
    Engine.cancelAnalysis();
    YoRHaAudio.stopBgm();
    if (window.Study) Study.onLeave();
    S.view = 'menu';
    document.body.dataset.view = 'menu';
    els.screenMenu.classList.remove('hidden');
    els.screenGame.classList.add('hidden');
    if (els.screenStudy) els.screenStudy.classList.add('hidden');
    sound('cancel');
    return true;
  }

  function showGameScreen() {
    closeMobileDrawer();
    if (window.Study) Study.onLeave();
    S.view = 'game';
    document.body.dataset.view = 'game';
    els.screenMenu.classList.add('hidden');
    if (els.screenStudy) els.screenStudy.classList.add('hidden');
    els.screenGame.classList.remove('hidden');
    YoRHaAudio.startBgm();
    syncAnalysisVisibility();
  }

  function showStudyScreen(matchRec) {
    if (S.online.active) disconnectOnlineSession();
    closeMobileDrawer();
    clearPauseCover();
    if (S.annotMode) { S.annotMode = false; syncAnnotToggleUI(); }
    clearUserAnnotations();
    S.moveToken++;
    S.review.token++;
    if (S.review.active) exitReview();
    stopClock();
    Engine.cancelAnalysis();
    YoRHaAudio.stopBgm();
    S.view = 'study';
    document.body.dataset.view = 'study';
    els.screenMenu.classList.add('hidden');
    els.screenGame.classList.add('hidden');
    if (els.screenStudy) els.screenStudy.classList.remove('hidden');
    if (window.Study) {
      Study.open();
      if (matchRec && typeof Study.openMatchInStudy === 'function') {
        Study.openMatchInStudy(matchRec);
      }
    }
  }

  function openCurrentMatchInStudy() {
    if (!S.history.length) {
      toast(T('review.needGame'));
      return;
    }
    const rec = buildMatchRecord();
    showStudyScreen(rec);
  }

  function syncBoardControlsPlacement() {
    const ctrl = els.boardControls;
    const colCenter = els.colCenter;
    const sideBody = els.sideBoxBody;
    if (ctrl && colCenter && sideBody) {
      if (S.review.active) {
        const fileAct = sideBody.querySelector('.file-actions');
        if (ctrl.parentNode !== sideBody) sideBody.insertBefore(ctrl, fileAct || null);
      } else if (ctrl.parentNode !== colCenter) {
        colCenter.appendChild(ctrl);
      }
    }
    const pzCtrl = els.puzzleTopControls;
    const colRight = els.colRight;
    const sideBox = els.sideBox;
    if (pzCtrl && sideBody && colRight) {
      if (window.innerWidth > 1080) {
        if (pzCtrl.parentNode !== sideBody) {
          sideBody.insertBefore(pzCtrl, els.panePuzzleActive || sideBody.firstChild || null);
        }
      } else if (pzCtrl.parentNode !== colRight) {
        colRight.insertBefore(pzCtrl, sideBox || colRight.firstChild || null);
      }
    }
  }

  function syncModeChrome() {
    const isPuzzle = S.mode === 'puzzle' && !S.review.active;
    const isOnline = S.mode === 'online' && !S.review.active;
    const brand = isPuzzle ? 'NieR Chess || Puzzle' : (isOnline ? 'NieR Chess || Online' : 'NieR Chess');
    if (els.desktopBrand) els.desktopBrand.textContent = brand;
    if (els.mobileBrand) els.mobileBrand.textContent = brand;
    if (els.sideBoxTitle) els.sideBoxTitle.textContent = T(isPuzzle ? 'ui.puzzleBox' : 'ui.movesReview');
    if (els.puzzleTopControls) els.puzzleTopControls.classList.toggle('hidden', !isPuzzle);
    syncAnnotToggleUI();
  }

  function syncAnalysisVisibility() {
    const showAnalysis = S.liveEval || S.review.active;
    document.body.dataset.liveEval = showAnalysis ? 'true' : 'false';
    document.body.dataset.mode = S.review.active ? 'review' : S.mode;
    if (els.evalBar) els.evalBar.classList.toggle('hidden', !showAnalysis);
    if (els.paneCoach) els.paneCoach.classList.toggle('hidden', !showAnalysis);
    if (els.reviewControlsWrap) els.reviewControlsWrap.classList.toggle('hidden', !S.review.active);
    if (els.paneBot) els.paneBot.classList.toggle('hidden', S.mode !== 'bot');
    if (els.panePuzzleActive) els.panePuzzleActive.classList.toggle('hidden', S.mode !== 'puzzle');
    syncOnlineBanner();
    if (els.coachSource) els.coachSource.classList.add('hidden');
    syncModeChrome();
    syncBoardControlsPlacement();
  }

  function fmtClock(ms) {
    if (!S.clock.enabled) return '∞';
    ms = Math.max(0, ms);
    const s = Math.ceil(ms / 1000);
    if (ms < 10000) return (ms / 1000).toFixed(1);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function playerLabel(p) {
    if (!p) return { name: '—', elo: '' };
    if (p.isBot) { const b = Bots.get(p.botId); return { name: I18N.pick(b.name), elo: b.elo }; }
    return { name: p.name, elo: p.elo };
  }
  function isHumanTurn() {
    const turn = S.chess.turn();
    if (S.mode === 'pvp') return true;
    if (S.mode === 'bot') return turn === S.playerColor;
    if (S.mode === 'online') return S.online.active && !S.gameOver && turn === S.playerColor;
    if (S.mode === 'puzzle') return S.puzzle && !S.puzzle.solved && !S.puzzle.busy && !S.puzzle.canonical && turn === S.puzzle.playerColor;
    return false;
  }
  function canInteract() {
    return !S.paused && !S.annotMode && ['bot', 'pvp', 'online', 'puzzle'].indexOf(S.mode) >= 0 && !S.gameOver && !S.viewFen && isHumanTurn() && !promoResolve;
  }
  function setStatus(fn, alert) { S.statusFn = fn; S.statusAlert = !!alert; renderStatus(); }
  function renderStatus() {
    if (!els.status) return;
    els.status.textContent = S.statusFn ? S.statusFn() : T('status.idle');
    els.status.classList.toggle('alert', S.statusAlert);
  }

  /* ------------------------------------------------------------------
     Board construction, rendering & 0.2s Piece Slide Animation
     ------------------------------------------------------------------ */
  function buildBoard() {
    const board = els.board;
    board.innerHTML = '';
    squares = {};
    lastAnnotRenderSig = '';
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const file = S.orientation === 'w' ? col : 7 - col;
        const rank = S.orientation === 'w' ? 7 - row : row;
        const sq = FILES[file] + (rank + 1);
        const d = document.createElement('div');
        d.className = 'sq ' + ((file + rank) % 2 === 1 ? 'light' : 'dark');
        d.dataset.sq = sq;
        if (col === 0) { const c = document.createElement('span'); c.className = 'coord rank'; c.textContent = rank + 1; d.appendChild(c); }
        if (row === 7) { const c = document.createElement('span'); c.className = 'coord file'; c.textContent = FILES[file]; d.appendChild(c); }
        const p = document.createElement('div'); p.className = 'piece'; d.appendChild(p);
        d._piece = p; d._code = '';
        board.appendChild(d);
        squares[sq] = d;
      }
    }
    if (els.evalBar) els.evalBar.classList.toggle('flipped', S.orientation === 'b');
  }

  function queueMoveAnimation(m) {
    if (!m || !m.from || !m.to) return;
    const list = [{ from: m.from, to: m.to }];
    // Also animate rook during castling
    if (m.flags && m.flags.indexOf('k') >= 0) {
      const rank = m.color === 'w' ? '1' : '8';
      list.push({ from: 'h' + rank, to: 'f' + rank });
    } else if (m.flags && m.flags.indexOf('q') >= 0) {
      const rank = m.color === 'w' ? '1' : '8';
      list.push({ from: 'a' + rank, to: 'd' + rank });
    }
    S.pendingAnims = list;
  }

  function runPendingAnimations() {
    if (!S.pendingAnims || !S.pendingAnims.length) return;
    const anims = S.pendingAnims.slice();
    S.pendingAnims = [];
    anims.forEach(a => {
      const fromSq = squares[a.from];
      const toSq = squares[a.to];
      if (!fromSq || !toSq || !toSq._piece) return;
      const rFrom = fromSq.getBoundingClientRect();
      const rTo = toSq.getBoundingClientRect();
      if (!rFrom.width || !rTo.width) return;
      const dx = rFrom.left - rTo.left;
      const dy = rFrom.top - rTo.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      const pEl = toSq._piece;
      pEl.style.transition = 'none';
      pEl.style.transform = 'translate(' + dx + 'px, ' + dy + 'px)';
      pEl.style.zIndex = '18';
      void pEl.offsetWidth; // force reflow before 0.2s transition
      pEl.style.transition = 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)';
      pEl.style.transform = 'translate(0px, 0px)';
      setTimeout(() => {
        if (pEl) {
          pEl.style.transition = '';
          pEl.style.transform = '';
          pEl.style.zIndex = '';
        }
      }, 215);
    });
  }

  function currentFen() { return S.viewFen || S.chess.fen(); }

  function render() {
    const fen = currentFen();
    const c = S.viewFen ? new Chess(fen) : S.chess;
    const board = c.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = FILES[f] + (8 - r);
        const d = squares[sq]; if (!d) continue;
        const p = board[r][f];
        const code = p ? p.color + p.type : '';
        if (d._code !== code) { d._piece.innerHTML = p ? pieceSVG(p.color, p.type) : ''; d._code = code; }
        d.classList.remove('last', 'selected', 'legal', 'capture', 'check', 'hint-sq', 'drag-over');
        const mark = d.querySelector('.cls-mark'); if (mark) mark.remove();
      }
    }
    // last move
    const last = lastMoveForDisplay();
    if (last) {
      if (squares[last.from]) squares[last.from].classList.add('last');
      if (squares[last.to]) squares[last.to].classList.add('last');
    }
    // classification mark (only when Analysis is ON or in Review)
    if (last && last.cls && squares[last.to] && (S.liveEval || S.review.active)) {
      const m = document.createElement('span');
      m.className = 'cls-mark';
      m.style.background = CLS_COLORS[last.cls];
      m.textContent = I18N.CLASS_SYMBOL[last.cls] === 'BOOK' ? 'B' : (I18N.CLASS_SYMBOL[last.cls] === 'GOOD' ? 'G' : I18N.CLASS_SYMBOL[last.cls]);
      squares[last.to].appendChild(m);
    }
    // check
    if (c.in_check()) {
      const turn = c.turn();
      for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
        const p = board[r][f];
        if (p && p.type === 'k' && p.color === turn) squares[FILES[f] + (8 - r)].classList.add('check');
      }
    }
    // selection
    if (S.selected && !S.viewFen && squares[S.selected]) {
      squares[S.selected].classList.add('selected');
      const settings = YStorage.getSettings();
      if (settings.showLegal) {
        S.legal.forEach(m => {
          const d = squares[m.to];
          if (d) { d.classList.add('legal'); if (m.captured) d.classList.add('capture'); }
        });
      }
    }
    if (S.puzzle && S.puzzle.hintSq && squares[S.puzzle.hintSq]) squares[S.puzzle.hintSq].classList.add('hint-sq');
    runPendingAnimations();
    renderArrows();
    renderUserAnnotations();
    renderPlayers();
  }

  function lastMoveForDisplay() {
    if (S.review.active) {
      const i = S.review.index;
      if (i <= 0) return null;
      const h = S.history[i - 1];
      return { from: h.uci.slice(0, 2), to: h.uci.slice(2, 4), cls: h.cls ? h.cls.cls : null };
    }
    if (S.viewFen) return null;
    const h = S.history[S.history.length - 1];
    if (!h) return null;
    return { from: h.uci.slice(0, 2), to: h.uci.slice(2, 4), cls: (S.liveEval && h.cls) ? h.cls.cls : null };
  }

  /* ---------- arrows ---------- */
  function sqCenter(sq) {
    const file = FILES.indexOf(sq[0]); const rank = parseInt(sq[1], 10) - 1;
    const col = S.orientation === 'w' ? file : 7 - file;
    const row = S.orientation === 'w' ? 7 - rank : rank;
    return { x: col * 100 + 50, y: row * 100 + 50 };
  }
  function drawArrows(list) { S.arrows = list || []; renderArrows(); }
  function clearArrows() { S.arrows = []; renderArrows(); }
  function renderArrows() {
    const g = els.arrowGroup;
    if (!g) return;
    g.innerHTML = '';
    S.arrows.forEach(a => {
      if (!a || !a.from || !a.to || a.from === a.to) return;
      const p1 = sqCenter(a.from), p2 = sqCenter(a.to);
      const dx = p2.x - p1.x, dy = p2.y - p1.y; const len = Math.hypot(dx, dy);
      const ux = dx / len, uy = dy / len;
      const sx = p1.x + ux * 18, sy = p1.y + uy * 18;
      const ex = p2.x - ux * 34, ey = p2.y - uy * 34;
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', sx); line.setAttribute('y1', sy); line.setAttribute('x2', ex); line.setAttribute('y2', ey);
      line.setAttribute('stroke', ARROW_COLORS[a.color] || ARROW_COLORS.cyan);
      line.setAttribute('stroke-width', a.width || 15);
      line.setAttribute('stroke-opacity', a.opacity || 0.88);
      line.setAttribute('marker-end', 'url(#ah-' + (a.color || 'cyan') + ')');
      line.setAttribute('class', 'arrow-anim');
      g.appendChild(line);
    });
  }

  /* ---------- desktop gameplay annotations ---------- */
  function userAnnotColor(e) {
    if (e.ctrlKey) return 'red';
    if (e.altKey) return 'blue';
    if (e.shiftKey) return 'green';
    return 'yellow';
  }
  function canUseBoardAnnotations(e) {
    return !!(e && e.pointerType === 'mouse' && (S.mode === 'bot' || S.mode === 'pvp' || S.mode === 'online' || S.mode === 'puzzle') && !S.paused && !S.review.active);
  }
  function clearUserAnnotations() {
    S.userAnnot.arrows = [];
    S.userAnnot.highlights = [];
    annotDrag = null;
    lastAnnotRenderSig = '';
    renderUserAnnotations();
  }
  function toggleUserHighlight(sq, color) {
    const list = S.userAnnot.highlights;
    const idx = list.findIndex(h => h.sq === sq);
    if (idx >= 0) {
      if (list[idx].color === color) list.splice(idx, 1);
      else list[idx].color = color;
    } else {
      list.push({ sq, color });
    }
  }
  function toggleUserArrow(from, to, color) {
    if (!from || !to || from === to) return;
    const list = S.userAnnot.arrows;
    let firstIdx = -1;
    // Ensure deduplication even if duplicate entries somehow existed
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i] && list[i].from === from && list[i].to === to) {
        if (firstIdx < 0) firstIdx = i;
        else list.splice(i, 1);
      }
    }
    firstIdx = list.findIndex(a => a && a.from === from && a.to === to);
    if (firstIdx >= 0) {
      if (list[firstIdx].color === color) list.splice(firstIdx, 1);
      else list[firstIdx].color = color;
    } else {
      list.push({ from, to, color });
    }
  }
  function buildAnnotArrowPath(p1, p2) {
    if (!p1 || !p2 || (p1.x === p2.x && p1.y === p2.y)) return null;
    const cacheKey = p1.x + ',' + p1.y + ',' + p2.x + ',' + p2.y;
    const cached = annotPathCache.get(cacheKey);
    if (cached) return cached;

    const w = 7.5;
    const hw = 21;
    const headLen = 35;
    const tipInset = 9;
    const edgePeek = 12;
    const f = (n) => Number(n.toFixed(2));
    const ptsStr = (pts) => 'M ' + pts.map(p => f(p[0]) + ' ' + f(p[1])).join(' L ') + ' Z';

    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);

    let out = null;
    if ((Math.abs(adx - 200) < 1 && Math.abs(ady - 100) < 1) || (Math.abs(adx - 100) < 1 && Math.abs(ady - 200) < 1)) {
      const horizMajor = adx > ady;
      const u1x = horizMajor ? Math.sign(dx) : 0;
      const u1y = horizMajor ? 0 : Math.sign(dy);
      const u2x = horizMajor ? 0 : Math.sign(dx);
      const u2y = horizMajor ? Math.sign(dy) : 0;
      const cx = horizMajor ? p2.x : p1.x;
      const cy = horizMajor ? p1.y : p2.y;

      const startOffset = 50 - edgePeek;
      const sx = p1.x + u1x * startOffset;
      const sy = p1.y + u1y * startOffset;
      const bx = p2.x - u2x * (tipInset + headLen);
      const by = p2.y - u2y * (tipInset + headLen);
      const tx = p2.x - u2x * tipInset;
      const ty = p2.y - u2y * tipInset;

      out = {
        isKnight: true,
        d: ptsStr([
          [sx - u2x * w, sy - u2y * w],
          [cx + u1x * w - u2x * w, cy + u1y * w - u2y * w],
          [bx + u1x * w, by + u1y * w],
          [bx + u1x * hw, by + u1y * hw],
          [tx, ty],
          [bx - u1x * hw, by - u1y * hw],
          [bx - u1x * w, by - u1y * w],
          [cx - u1x * w + u2x * w, cy - u1y * w + u2y * w],
          [sx + u2x * w, sy + u2y * w]
        ])
      };
    } else {
      const len = Math.hypot(dx, dy);
      if (!len) return null;
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;
      const dEdge = 50 / Math.max(Math.abs(ux), Math.abs(uy));
      const startOffset = Math.min(len - headLen - tipInset - 6, Math.max(24, dEdge - edgePeek));
      const sx = p1.x + ux * startOffset;
      const sy = p1.y + uy * startOffset;
      const bx = p2.x - ux * (tipInset + headLen);
      const by = p2.y - uy * (tipInset + headLen);
      const tx = p2.x - ux * tipInset;
      const ty = p2.y - uy * tipInset;

      out = {
        isKnight: false,
        d: ptsStr([
          [sx + nx * w, sy + ny * w],
          [bx + nx * w, by + ny * w],
          [bx + nx * hw, by + ny * hw],
          [tx, ty],
          [bx - nx * hw, by - ny * hw],
          [bx - nx * w, by - ny * w],
          [sx - nx * w, sy - ny * w]
        ])
      };
    }
    annotPathCache.set(cacheKey, out);
    return out;
  }
  function syncSquareHighlightMap(sqMap, hlMap, palette) {
    Object.keys(sqMap).forEach(sq => {
      const d = sqMap[sq];
      if (!d) return;
      const h = hlMap ? hlMap.get(sq) : null;
      if (h) {
        if (!d._annotHl) {
          const el = document.createElement('span');
          el.className = 'sq-annot-hl';
          if (d.firstChild) d.insertBefore(el, d.firstChild);
          else d.appendChild(el);
          d._annotHl = el;
        }
        const colName = palette[h.color] ? h.color : 'yellow';
        d._annotHl.style.background = palette[colName];
        d._annotHl.style.opacity = h.preview ? '0.28' : '0.42';
        d._annotHl.style.display = 'block';
        d.dataset.annotColor = colName;
      } else if (d._annotHl) {
        d._annotHl.style.display = 'none';
        if (d.dataset) delete d.dataset.annotColor;
      }
    });
  }

  function renderUserAnnotations(previewItem) {
    const hlGroup = els.userAnnotHighlights;
    const arrGroup = els.userAnnotArrows;
    if (!hlGroup || !arrGroup) return;
    if (S.mode !== 'bot' && S.mode !== 'pvp' && S.mode !== 'online' && S.mode !== 'puzzle') {
      if (lastAnnotRenderSig !== '') {
        hlGroup.innerHTML = '';
        arrGroup.innerHTML = '';
        syncSquareHighlightMap(squares, null, USER_ANNOT_COLORS);
        lastAnnotRenderSig = '';
      }
      return;
    }

    const hlMap = new Map();
    S.userAnnot.highlights.forEach(h => {
      if (h && h.sq && squares[h.sq]) hlMap.set(h.sq, { sq: h.sq, color: h.color, preview: false });
    });
    if (previewItem && previewItem.sq && squares[previewItem.sq]) {
      hlMap.set(previewItem.sq, { sq: previewItem.sq, color: previewItem.color, preview: true });
    }

    const arrMap = new Map();
    S.userAnnot.arrows.forEach(a => {
      if (a && a.from && a.to && a.from !== a.to) {
        arrMap.set(a.from + '>' + a.to, { from: a.from, to: a.to, color: a.color, preview: false });
      }
    });
    if (previewItem && previewItem.from && previewItem.to && previewItem.from !== previewItem.to) {
      arrMap.set(previewItem.from + '>' + previewItem.to, {
        from: previewItem.from, to: previewItem.to, color: previewItem.color, preview: true
      });
    }

    const sigParts = [S.mode, S.orientation];
    hlMap.forEach(h => sigParts.push('H:' + h.sq + ':' + (h.color || 'yellow') + ':' + (h.preview ? 1 : 0)));
    arrMap.forEach(a => sigParts.push('A:' + a.from + '>' + a.to + ':' + (a.color || 'yellow') + ':' + (a.preview ? 1 : 0)));
    const sig = sigParts.join('|');
    if (sig === lastAnnotRenderSig) return;
    lastAnnotRenderSig = sig;

    hlGroup.innerHTML = '';
    arrGroup.innerHTML = '';
    syncSquareHighlightMap(squares, hlMap, USER_ANNOT_COLORS);

    arrMap.forEach(a => {
      const p1 = sqCenter(a.from);
      const p2 = sqCenter(a.to);
      const geom = buildAnnotArrowPath(p1, p2);
      if (!geom) return;
      const colorName = USER_ANNOT_COLORS[a.color] ? a.color : 'yellow';
      const pathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      pathEl.setAttribute('d', geom.d);
      pathEl.setAttribute('fill', USER_ANNOT_COLORS[colorName]);
      pathEl.setAttribute('fill-opacity', a.preview ? '0.55' : '0.88');
      pathEl.setAttribute('data-knight', geom.isKnight ? 'true' : 'false');
      arrGroup.appendChild(pathEl);
    });
  }

  /* ---------- players / clocks / captured ---------- */
  function renderPlayers() {
    const topColor = S.orientation === 'w' ? 'b' : 'w';
    const botColor = S.orientation;
    fillBar(els.barTop, topColor);
    fillBar(els.barBottom, botColor);
  }
  function fillBar(bar, color) {
    if (!bar) return;
    bar.classList.toggle('side-w', color === 'w');
    bar.classList.toggle('side-b', color === 'b');
    const p = color === 'w' ? S.white : S.black;
    const lbl = playerLabel(p);
    const pc = bar.querySelector('.pcolor');
    if (pc) {
      pc.className = 'pcolor ' + color;
      pc.innerHTML = pieceSVG(color, 'k');
    }
    bar.querySelector('.pname').textContent = lbl.name;
    bar.querySelector('.pelo').textContent = lbl.elo ? '(' + lbl.elo + ')' : '';
    const clk = bar.querySelector('.pclock');
    clk.textContent = S.clock.enabled ? fmtClock(S.clock[color]) : '∞';
    clk.classList.toggle('low', S.clock.enabled && S.clock[color] < 20000);
    const inMatch = !S.gameOver && !S.review.active && ['bot', 'pvp', 'puzzle'].indexOf(S.mode) >= 0;
    const isOwnClock = inMatch && (
      S.mode === 'pvp' ||
      (S.mode === 'bot' && color === S.playerColor) ||
      (S.mode === 'puzzle' && S.puzzle && color === S.puzzle.playerColor) ||
      bar === els.barBottom
    );
    clk.classList.toggle('pausable', isOwnClock);
    clk.onclick = isOwnClock ? () => {
      if (S.paused && !isMobilePauseMode()) resumeGame();
      else pauseGame();
    } : null;
    const active = inMatch && S.chess.turn() === color;
    bar.classList.toggle('active-turn', active);
    // captured material (pieces this side has taken)
    const fen = currentFen().split(' ')[0];
    const count = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
    for (const ch of fen) {
      if (/[pnbrq]/.test(ch)) count.b[ch]++;
      else if (/[PNBRQ]/.test(ch)) count.w[ch.toLowerCase()]++;
    }
    const init = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const opp = color === 'w' ? 'b' : 'w';
    let html = '', mat = 0;
    ['q', 'r', 'b', 'n', 'p'].forEach(t => {
      const taken = Math.max(0, init[t] - count[opp][t]);
      if (taken > 0) {
        let items = '';
        for (let i = 0; i < taken; i++) {
          items += '<span class="cap-piece" style="z-index:' + (10 - i) + '">' + PIECE_GLYPH[t] + '</span>';
        }
        html += '<span class="cap-group cap-' + t + '">' + items + '</span>';
      }
      mat += (count[color][t] - count[opp][t]) * Engine.VAL[t];
    });
    if (mat > 0) html += '<span class="adv">+' + mat + '</span>';
    bar.querySelector('.pcaptured').innerHTML = html;
  }

  /* ---------- eval bar ---------- */
  function updateEvalBar(analysis) {
    if (!analysis || !els.evalFill || !els.evalText) return;
    const w = Engine.winPercent(analysis.cpWhite);
    els.evalFill.style.height = w.toFixed(1) + '%';
    els.evalText.textContent = Engine.formatEval(analysis.cpWhite, analysis.mate);
  }
  function resetEvalBar() {
    if (!els.evalFill || !els.evalText) return;
    els.evalFill.style.height = '50%';
    els.evalText.textContent = '0.0';
  }

  /* ------------------------------------------------------------------
     Input: Desktop Drag-and-Drop (Chess.com style) + Touch Support
     ------------------------------------------------------------------ */
  function squareFromPoint(x, y) {
    const r = els.board.getBoundingClientRect();
    const bl = els.board.clientLeft || 0;
    const bt = els.board.clientTop || 0;
    const bw = els.board.clientWidth || r.width;
    const bh = els.board.clientHeight || r.height;
    const bx = r.left + bl;
    const by = r.top + bt;
    if (!bw || !bh || x < bx || x >= bx + bw || y < by || y >= by + bh) return null;
    const col = Math.min(7, Math.max(0, Math.floor((x - bx) / bw * 8)));
    const row = Math.min(7, Math.max(0, Math.floor((y - by) / bh * 8)));
    const file = S.orientation === 'w' ? col : 7 - col;
    const rank = S.orientation === 'w' ? 7 - row : row;
    return FILES[file] + (rank + 1);
  }
  function select(sq) {
    S.selected = sq;
    S.legal = S.chess.moves({ square: sq, verbose: true });
    sound('select');
    render();
  }
  function deselect() { S.selected = null; S.legal = []; render(); }

  function finalizeAnnotDrag(clientX, clientY) {
    if (!annotDrag) return;
    const a = annotDrag;
    annotDrag = null;
    try { if (els.board && a.id != null) els.board.releasePointerCapture(a.id); } catch (x) { /* */ }
    const ptSq = (typeof clientX === 'number' && typeof clientY === 'number') ? squareFromPoint(clientX, clientY) : null;
    const endSq = ptSq || a.curSq;
    if (endSq) {
      if (endSq === a.startSq) toggleUserHighlight(endSq, a.color);
      else toggleUserArrow(a.startSq, endSq, a.color);
    }
    renderUserAnnotations();
  }

  function onPointerDown(e) {
    if (e.button === 2) {
      if (canUseBoardAnnotations(e)) {
        e.preventDefault();
        YoRHaAudio.init();
        const sq = squareFromPoint(e.clientX, e.clientY);
        if (!sq) return;
        annotDrag = { id: e.pointerId, startSq: sq, curSq: sq, color: userAnnotColor(e), isTouchMode: false };
        try { els.board.setPointerCapture(e.pointerId); } catch (x) { /* */ }
        renderUserAnnotations({ sq, color: annotDrag.color });
      }
      return;
    }
    if (S.annotMode && (S.mode === 'bot' || S.mode === 'pvp' || S.mode === 'online' || S.mode === 'puzzle') && !S.paused && !S.review.active && (e.button === 0 || e.button === undefined)) {
      e.preventDefault();
      YoRHaAudio.init();
      const sq = squareFromPoint(e.clientX, e.clientY);
      if (!sq) return;
      const touchCol = USER_ANNOT_COLORS[S.annotColor] ? S.annotColor : 'yellow';
      annotDrag = { id: e.pointerId, startSq: sq, curSq: sq, color: touchCol, isTouchMode: true };
      try { els.board.setPointerCapture(e.pointerId); } catch (x) { /* */ }
      renderUserAnnotations({ sq, color: touchCol });
      return;
    }
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.pointerType === 'mouse' && (S.userAnnot.arrows.length || S.userAnnot.highlights.length)) {
      clearUserAnnotations();
    }
    YoRHaAudio.init();
    if (S.viewFen && !S.review.active) { exitPreview(); return; }
    if (!canInteract()) return;
    const sq = squareFromPoint(e.clientX, e.clientY);
    if (!sq) return;
    e.preventDefault();

    // Only allow tap-to-move on touch devices; desktop mouse requires drag-and-drop
    if (e.pointerType !== 'mouse' && S.selected && S.legal.some(m => m.to === sq)) {
      attemptMove(S.selected, sq, true);
      return;
    }

    const p = S.chess.get(sq);
    if (p && p.color === S.chess.turn()) {
      const wasSelected = S.selected === sq;
      select(sq);
      drag = {
        from: sq,
        x: e.clientX,
        y: e.clientY,
        id: e.pointerId,
        pointerType: e.pointerType,
        dragging: false,
        wasSelected,
        ghost: null
      };
      try { els.board.setPointerCapture(e.pointerId); } catch (x) { /* */ }
    } else if (S.selected) {
      deselect();
    }
  }

  function onPointerMove(e) {
    if (annotDrag && e.pointerId === annotDrag.id) {
      // Opera Mouse Gestures workaround: if right button (or primary touch button) is no longer held, commit immediately
      if (e.pointerType === 'mouse' && typeof e.buttons === 'number') {
        const expectedMask = annotDrag.isTouchMode ? 1 : 2;
        if ((e.buttons & expectedMask) === 0) {
          finalizeAnnotDrag();
          return;
        }
      }
      const sq = squareFromPoint(e.clientX, e.clientY);
      if (sq && sq !== annotDrag.curSq) {
        annotDrag.curSq = sq;
        if (sq === annotDrag.startSq) renderUserAnnotations({ sq, color: annotDrag.color });
        else renderUserAnnotations({ from: annotDrag.startSq, to: sq, color: annotDrag.color });
      }
      return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    const dist = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
    if (!drag.dragging && dist > 3) {
      drag.dragging = true;
      const g = document.createElement('div');
      g.className = 'drag-ghost';
      const size = els.board.getBoundingClientRect().width / 8;
      g.style.width = size + 'px';
      g.style.height = size + 'px';
      const p = S.chess.get(drag.from);
      if (p) g.innerHTML = pieceSVG(p.color, p.type);
      document.body.appendChild(g);
      drag.ghost = g;
      if (squares[drag.from] && squares[drag.from]._piece) {
        squares[drag.from]._piece.classList.add('dragging-src');
      }
    }
    if (drag.dragging && drag.ghost) {
      drag.ghost.style.left = e.clientX + 'px';
      drag.ghost.style.top = e.clientY + 'px';
      const over = squareFromPoint(e.clientX, e.clientY);
      Object.values(squares).forEach(d => d.classList.remove('drag-over'));
      if (over && squares[over]) squares[over].classList.add('drag-over');
    }
  }

  function onPointerUp(e) {
    if (annotDrag && (e.pointerId === annotDrag.id || e.pointerId === undefined)) {
      finalizeAnnotDrag(e.clientX, e.clientY);
      return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    try { els.board.releasePointerCapture(e.pointerId); } catch (x) { /* */ }
    if (d.ghost) d.ghost.remove();
    if (squares[d.from] && squares[d.from]._piece) {
      squares[d.from]._piece.classList.remove('dragging-src');
    }
    Object.values(squares).forEach(s => s.classList.remove('drag-over'));

    if (d.dragging) {
      const to = squareFromPoint(e.clientX, e.clientY);
      const legalMoves = S.chess.moves({ square: d.from, verbose: true });
      if (to && to !== d.from && legalMoves.some(m => m.to === to)) {
        attemptMove(d.from, to, true);
      } else {
        render();
      }
    } else if (d.wasSelected) {
      deselect();
    }
  }

  function onPointerCancel() {
    if (annotDrag) {
      try { if (els.board && annotDrag.id != null) els.board.releasePointerCapture(annotDrag.id); } catch (x) { /* */ }
      annotDrag = null;
      renderUserAnnotations();
    }
    if (!drag) return;
    if (drag.ghost) drag.ghost.remove();
    if (squares[drag.from] && squares[drag.from]._piece) {
      squares[drag.from]._piece.classList.remove('dragging-src');
    }
    drag = null;
    render();
  }

  async function attemptMove(from, to, animate) {
    const legalFromSq = S.chess.moves({ square: from, verbose: true });
    const cands = legalFromSq.filter(m => m.from === from && m.to === to);
    if (!cands.length) { sound('error'); render(); return; }
    let promotion;
    if (cands.some(m => m.promotion)) {
      promotion = await askPromotion(S.chess.turn());
      if (!promotion) { deselect(); return; }
    }
    S.selected = null;
    S.legal = [];
    playerMove({ from, to, promotion }, animate !== false);
  }

  function askPromotion(color) {
    return new Promise(resolve => {
      promoResolve = resolve;
      const box = $('promo-choices');
      box.innerHTML = '';
      ['q', 'r', 'b', 'n'].forEach(t => {
        const b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = pieceSVG(color, t);
        b.title = I18N.pieceName(t);
        b.onclick = (ev) => {
          ev.stopPropagation();
          const r = promoResolve;
          promoResolve = null;
          closeModal('modal-promo');
          if (r) r(t);
        };
        box.appendChild(b);
      });
      openModal('modal-promo');
    });
  }

  /* ------------------------------------------------------------------
     Move execution
     ------------------------------------------------------------------ */
  function recordMove(m, fenBefore) {
    const entry = {
      ply: S.history.length + 1, san: m.san, uci: m.from + m.to + (m.promotion || ''),
      color: m.color, piece: m.piece, captured: m.captured || null, flags: m.flags,
      fenBefore, fenAfter: S.chess.fen(), cls: null, ctx: null
    };
    S.history.push(entry);
    return entry;
  }
  function moveSound(m) {
    if (S.chess.in_check()) sound('check');
    else if (m.promotion) sound('promote');
    else if (m.flags.indexOf('k') >= 0 || m.flags.indexOf('q') >= 0) sound('castle');
    else if (m.captured) sound('capture');
    else sound('move');
  }
  function applyIncrement(color) {
    if (!S.clock.enabled) return;
    S.clock[color] += S.clock.inc;
  }

  function playerMove(mv, animate, fromRemote) {
    const fenBefore = S.chess.fen();
    const m = S.chess.move(mv);
    if (!m) { sound('error'); toast(T('alert.illegal'), true); render(); return; }
    const entry = recordMove(m, fenBefore);
    applyIncrement(m.color);
    moveSound(m);
    clearArrows();
    S.coach.optimalShown = false;
    if (S.puzzle && S.puzzle.hintSq) S.puzzle.hintSq = null;
    if (animate !== false) queueMoveAnimation(m);
    render();
    renderMoveList();
    if (S.mode === 'puzzle') { puzzleOnMove(entry); return; }
    const ended = checkGameEnd();
    if (S.mode === 'online' && !fromRemote && window.OnlineClient && S.online.active) {
      OnlineClient.sendMove({
        uci: entry.uci,
        san: m.san,
        fenAfter: S.chess.fen(),
        result: ended ? S.result : null,
        termination: ended ? S.termination : null
      });
    }
    if (ended) return;
    autoSaveCurrentMatch();
    startTurn();
    if (S.liveEval) coachEvaluate(entry);
  }

  function startTurn() {
    if (S.gameOver) return;
    const turn = S.chess.turn();
    if (S.mode === 'pvp') {
      const settings = YStorage.getSettings();
      if (settings.autoFlip && S.orientation !== turn) { S.orientation = turn; buildBoard(); render(); }
      setStatus(() => {
        if (S.chess.in_check()) return T('status.check') + ' ' + T('status.turnOf', { name: playerLabel(turn === 'w' ? S.white : S.black).name, color: sideName(turn) });
        return T('status.turnOf', { name: playerLabel(turn === 'w' ? S.white : S.black).name, color: sideName(turn) });
      }, S.chess.in_check());
      if (S.liveEval) prefetch();
    } else if (S.mode === 'bot') {
      if (turn === S.playerColor) {
        setStatus(() => (S.chess.in_check() ? T('status.check') + ' ' : '') + T('status.yourTurn', { color: sideName(turn) }), S.chess.in_check());
        if (S.liveEval) prefetch();
      } else {
        botMove();
      }
    } else if (S.mode === 'online') {
      const myTurn = turn === S.playerColor;
      const oppColor = S.playerColor === 'w' ? 'b' : 'w';
      const oppName = playerLabel(oppColor === 'w' ? S.white : S.black).name;
      setStatus(() => (S.chess.in_check() ? T('status.check') + ' ' : '') +
        (myTurn ? T('online.turnYou', { color: sideName(turn) }) : T('online.turnOpp', { name: oppName })), S.chess.in_check());
    }
    startClock();
  }

  async function prefetch() {
    if (S.review.active || !S.liveEval || ['bot', 'pvp', 'puzzle'].indexOf(S.mode) < 0) return;
    if (S.chess.in_checkmate()) {
      const whiteWon = S.chess.turn() === 'b';
      if (els.evalFill) els.evalFill.style.height = whiteWon ? '100%' : '0%';
      if (els.evalText) els.evalText.textContent = whiteWon ? '1-0' : '0-1';
      if (els.coachEval && !S.coach.entry) els.coachEval.textContent = whiteWon ? '1-0' : '0-1';
      return;
    }
    if (S.chess.in_draw() || S.chess.in_stalemate() || S.chess.in_threefold_repetition() || S.chess.insufficient_material()) {
      updateEvalBar({ cpWhite: 0, mate: null });
      if (els.coachEval && !S.coach.entry) els.coachEval.textContent = '0.00';
      return;
    }
    const fen = S.chess.fen();
    const token = S.moveToken;
    const hasFreshEntryCoach = !!(S.coach.entry && S.coach.entry === S.history[S.history.length - 1]);
    if (!S.coach.entry) {
      if (els.coachEval) els.coachEval.textContent = '…';
      S.coachFn = () => T('status.analyzing');
      renderCoachText();
    } else if (!hasFreshEntryCoach && els.coachEval) {
      els.coachEval.textContent = '…';
    }
    const a = await Engine.analyze(fen, { multiPV: 3, tag: 'prefetch', priority: 'normal' });
    if (!a || !S.liveEval || S.review.active || token !== S.moveToken || S.chess.fen() !== fen) return;
    updateEvalBar(a);
    const last = S.history[S.history.length - 1];
    if (!S.coach.entry || S.coach.entry !== last) {
      if (els.coachEval) els.coachEval.textContent = Engine.formatEval(a.cpWhite, a.mate);
    }
    if (!S.coach.entry) {
      if (S.mode === 'bot' && S.bot && last && last.color !== S.playerColor) {
        S.coachFn = () => T('coach.botMove', { name: I18N.pick(S.bot.name), move: last.san });
      } else {
        S.coachFn = null;
      }
      renderCoachText();
    }
  }

  function autoSaveCurrentMatch() {
    if ((S.mode !== 'bot' && S.mode !== 'pvp' && S.mode !== 'online') || !S.history.length) return;
    try {
      const rec = buildMatchRecord();
      const saved = YStorage.saveMatch(rec);
      if (saved && saved.id) S.matchId = saved.id;
      renderArchive();
    } catch (e) {
      console.warn(e);
    }
  }

  async function botMove() {
    const token = S.moveToken;
    const bot = S.bot;
    setStatus(() => T('status.botThinking', { name: I18N.pick(bot.name).toUpperCase() }));
    if (Math.random() < 0.12) botSay('thinking');
    const t0 = Date.now();
    const fen = S.chess.fen();
    let uci = null;
    try { uci = await Engine.getBotMove(fen, bot); } catch (e) { console.error(e); }
    const [dmin, dmax] = bot.thinkDelay || [300, 900];
    const wait = dmin + Math.random() * (dmax - dmin) - (Date.now() - t0);
    if (wait > 0) await sleep(wait);
    while (S.paused && !S.gameOver && token === S.moveToken) { await sleep(100); }
    if (token !== S.moveToken || S.gameOver || S.mode !== 'bot' || S.chess.fen() !== fen) return;
    let m = uci ? S.chess.move(Engine.parseUci(uci)) : null;
    if (!m) {
      const legal = S.chess.moves({ verbose: true });
      if (!legal.length) return;
      m = S.chess.move(legal[Math.floor(Math.random() * legal.length)]);
    }
    recordMove(m, fen);
    applyIncrement(m.color);
    moveSound(m);
    queueMoveAnimation(m);
    render();
    renderMoveList();
    if (S.chess.in_check()) botSay('botCheck');
    else if (m.captured && Engine.VAL[m.captured] >= 3 && Math.random() < 0.6) botSay('botCapture');
    if (!S.coach.entry || S.coach.entry.color !== S.playerColor) {
      S.coachFn = () => T('coach.botMove', { name: I18N.pick(bot.name), move: m.san });
      renderCoachText();
    }
    if (checkGameEnd()) return;
    autoSaveCurrentMatch();
    startTurn();
  }

  /* ------------------------------------------------------------------
     Game end
     ------------------------------------------------------------------ */
  function checkGameEnd() {
    const c = S.chess;
    if (c.in_checkmate()) { endGame(c.turn() === 'w' ? '0-1' : '1-0', 'checkmate'); return true; }
    if (c.in_stalemate()) { endGame('1/2-1/2', 'stalemate'); return true; }
    if (c.in_threefold_repetition()) { endGame('1/2-1/2', 'repetition'); return true; }
    if (c.insufficient_material()) { endGame('1/2-1/2', 'insufficient'); return true; }
    if (c.in_draw()) { endGame('1/2-1/2', 'fifty'); return true; }
    return false;
  }

  function endGame(result, termination) {
    S.gameOver = true; S.result = result; S.termination = termination;
    stopClock();
    S.moveToken++;
    sound('end');
    const winner = result === '1-0' ? 'w' : result === '0-1' ? 'b' : null;
    const nameOf = (c) => playerLabel(c === 'w' ? S.white : S.black).name.toUpperCase();
    setStatus(() => {
      if (termination === 'checkmate') return T('status.checkmate', { winner: nameOf(winner) });
      if (termination === 'timeout') return T('status.timeout', { winner: nameOf(winner) });
      if (termination === 'resign') return T('status.resigned', { winner: nameOf(winner), loser: nameOf(winner === 'w' ? 'b' : 'w') });
      return T('status.draw', { reason: T('draw.' + (termination || 'generic')) });
    }, true);
    if (S.mode === 'bot') {
      if (!winner) botSay('draw'); else botSay(winner === S.playerColor ? 'lose' : 'win');
    }
    renderPlayers();
    // auto-archive
    try { const rec = buildMatchRecord(); YStorage.saveMatch(rec); S.matchId = rec.id; renderArchive(); } catch (e) { console.warn(e); }
    S.goFn = () => {
      let title = T('go.over');
      if (S.mode === 'bot') title = !winner ? T('go.draw') : (winner === S.playerColor ? T('go.win') : T('go.lose'));
      else if (!winner) title = T('go.draw');
      return { title, text: T('go.text', { result: S.statusFn(), score: result }) };
    };
    renderGameOver();
    setTimeout(() => openModal('modal-gameover'), 450);
  }
  function renderGameOver() {
    if (!S.goFn) return;
    const g = S.goFn();
    $('go-title').textContent = g.title;
    $('go-text').textContent = g.text;
  }

  /* ------------------------------------------------------------------
     Clocks
     ------------------------------------------------------------------ */
  function setupClock(tc) {
    stopClock();
    S.timeControl = tc;
    if (!tc || tc === 'none') { S.clock = { enabled: false, w: 0, b: 0, inc: 0, last: 0, timer: null }; return; }
    const [min, inc] = tc.split('+').map(Number);
    S.clock = { enabled: true, w: min * 60000, b: min * 60000, inc: (inc || 0) * 1000, last: 0, timer: null };
  }
  function startClock() {
    if (!S.clock.enabled || S.gameOver || S.paused) return;
    if (S.history.length === 0) return; // clock starts after first move
    S.clock.last = Date.now();
    if (S.clock.timer) return;
    S.clock.timer = setInterval(tickClock, 200);
  }
  function stopClock() { if (S.clock.timer) { clearInterval(S.clock.timer); S.clock.timer = null; } }
  function tickClock() {
    if (S.gameOver || S.paused || !S.clock.enabled || S.review.active) { stopClock(); return; }
    const now = Date.now();
    const turn = S.chess.turn();
    S.clock[turn] -= now - S.clock.last;
    S.clock.last = now;
    if (S.clock[turn] <= 0) {
      S.clock[turn] = 0;
      renderPlayers();
      if (S.mode === 'online' && window.OnlineClient && S.online.active && OnlineClient.isConnected()) {
        OnlineClient.sendTimeout();
      } else {
        endGame(turn === 'w' ? '0-1' : '1-0', 'timeout');
      }
      return;
    }
    if (S.clock[turn] < 10000 && Math.floor(S.clock[turn] / 1000) !== Math.floor((S.clock[turn] + 200) / 1000)) sound('tick');
    renderPlayers();
  }

  /* ------------------------------------------------------------------
     New game / takeback / resign / online lobby
     ------------------------------------------------------------------ */
  function resetCommon(opts) {
    opts = opts || {};
    if (!opts.keepOnline && S.online.active) {
      disconnectOnlineSession();
    }
    S.moveToken++;
    S.review.token++;
    Engine.cancelAnalysis();
    stopClock();
    clearPauseCover();
    S.history = []; S.gameOver = false; S.result = null; S.termination = null;
    S.selected = null; S.legal = []; S.viewFen = null; S.arrows = [];
    clearUserAnnotations();
    S.pendingAnims = [];
    S.coach = { entry: null, optimalShown: false };
    S.review = { active: false, index: 0, fens: [], ready: false, token: S.review.token, summary: null };
    S.puzzle = null; S.matchId = null; S.matchTimestamp = new Date().toISOString();
    S.matchTitle = null; S.matchFavorite = false;
    if (S.annotMode) { S.annotMode = false; syncAnnotToggleUI(); }
    S.coachFn = null; S.goFn = null;
    els.reviewSummary.classList.add('hidden');
    els.evalGraph.classList.add('hidden');
    els.reviewComment.classList.add('hidden');
    els.reviewProgress.classList.add('hidden');
    if (els.reviewControlsWrap) els.reviewControlsWrap.classList.add('hidden');
    syncBoardControlsPlacement();
    resetCoach();
    resetEvalBar();
  }

  function renderPvpColorBadges() {
    const topCol = S.setup.pvpTopColor === 'b' ? 'b' : 'w';
    const botCol = topCol === 'w' ? 'b' : 'w';
    const topEl = $('pvp-king-top');
    const botEl = $('pvp-king-bottom');
    if (topEl) {
      topEl.innerHTML = pieceSVG(topCol, 'k');
      topEl.classList.toggle('is-white', topCol === 'w');
      topEl.classList.toggle('is-black', topCol === 'b');
      topEl.title = sideName(topCol);
    }
    if (botEl) {
      botEl.innerHTML = pieceSVG(botCol, 'k');
      botEl.classList.toggle('is-white', botCol === 'w');
      botEl.classList.toggle('is-black', botCol === 'b');
      botEl.title = sideName(botCol);
    }
    const swBtn = $('btn-pvp-switch');
    if (swBtn) swBtn.classList.toggle('swapped', topCol === 'b');
  }

  function initPvpSetupFields() {
    const profile = YStorage.getProfile();
    S.setup.pvpTopColor = 'w';
    const p1El = $('pvp-player1-name');
    const p2El = $('pvp-player2-name');
    if (p1El) p1El.value = profile.p1.name || 'Player 1';
    if (p2El) {
      p2El.value = S.setup.pvpP2Name || (profile.p2.name && profile.p2.name !== 'Player 2' ? profile.p2.name : '');
    }
    if ($('opt-autoflip')) $('opt-autoflip').checked = !!YStorage.getSettings().autoFlip;
    renderPvpColorBadges();
  }

  function openSetupModal(mode) {
    if (mode) S.setup.mode = mode;
    document.querySelectorAll('#mode-select .seg-btn').forEach(x => x.classList.toggle('active', x.dataset.mode === S.setup.mode));
    $('bot-setup').classList.toggle('hidden', S.setup.mode !== 'bot');
    $('pvp-setup').classList.toggle('hidden', S.setup.mode !== 'pvp');
    initPvpSetupFields();
    renderBotRoster();
    if (els.tcSelect) syncCustomSelect(els.tcSelect);
    openModal('modal-setup');
  }

  function switchOnlineTab(tab) {
    S.setup.onlineTab = tab === 'join' ? 'join' : 'create';
    document.querySelectorAll('#online-tab-select .seg-btn').forEach(x => {
      x.classList.toggle('active', x.dataset.tab === S.setup.onlineTab);
    });
    if ($('online-pane-create')) $('online-pane-create').classList.toggle('hidden', S.setup.onlineTab !== 'create');
    if ($('online-pane-join')) $('online-pane-join').classList.toggle('hidden', S.setup.onlineTab !== 'join');
  }

  function setOnlineLobbyStatus(elId, msg, isErr) {
    const el = $(elId);
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('err', !!isErr);
  }

  function openOnlineModal(initialTab, prefillJoin) {
    const profile = YStorage.getProfile();
    const nameEl = $('online-player-name');
    const eloEl = $('online-player-elo');
    if (nameEl) nameEl.value = profile.p1.name || 'Player 1';
    if (eloEl) eloEl.value = profile.p1.elo || 600;
    if ($('online-tc-select')) {
      $('online-tc-select').value = YStorage.getSettings().timeControl || 'none';
      syncCustomSelect($('online-tc-select'));
    }
    const waitBox = $('online-waiting-box');
    if (waitBox) waitBox.classList.toggle('hidden', !(window.OnlineClient && OnlineClient.isActive() && OnlineClient.getSession().status === 'waiting'));
    if ($('online-join-input')) {
      $('online-join-input').value = prefillJoin != null ? String(prefillJoin) : '';
    }
    setOnlineLobbyStatus('online-join-status', '', false);
    switchOnlineTab(initialTab || 'create');
    openModal('modal-online');
    if (nameEl && prefillJoin) {
      setTimeout(() => { try { nameEl.focus(); nameEl.select(); } catch (x) { /* */ } }, 20);
    }
  }

  function startOnlineGameFromRoomState(roomState, yourColor) {
    if (!roomState) return;
    if (S.review.active) exitReview();
    S.liveEval = false;
    YStorage.saveSettings({ liveEval: false });
    resetCommon({ keepOnline: true });

    const oppColor = yourColor === 'w' ? 'b' : 'w';
    S.online.active = true;
    S.online.roomId = roomState.roomId;
    S.online.inviteUrl = window.OnlineClient ? OnlineClient.buildInviteUrl(roomState.roomId) : '';
    S.online.opponentConnected = !!(roomState.players && roomState.players[oppColor] && roomState.players[oppColor].connected);
    S.online.gameSeq = roomState.gameSeq || 1;
    S.online.rematchPending = false;

    closeModal('modal-online');
    closeModal('modal-rematch');
    closeModal('modal-gameover');
    closeModal('modal-setup');
    showGameScreen();

    S.mode = 'online';
    S.playerColor = yourColor === 'b' ? 'b' : 'w';
    S.orientation = S.playerColor;
    S.bot = null;
    S.chess = new Chess();
    S.startFen = roomState.startFen || Engine.START_FEN;
    if (S.startFen !== Engine.START_FEN) S.chess.load(S.startFen);

    S.history = [];
    for (const mv of roomState.moves || []) {
      const fenBefore = S.chess.fen();
      const m = S.chess.move(mv.uci ? Engine.parseUci(mv.uci) : mv.san);
      if (!m) break;
      S.history.push({
        ply: S.history.length + 1,
        san: m.san,
        uci: m.from + m.to + (m.promotion || ''),
        color: m.color,
        piece: m.piece,
        captured: m.captured || null,
        flags: m.flags,
        fenBefore,
        fenAfter: S.chess.fen(),
        cls: null,
        ctx: null
      });
    }

    const wP = roomState.players && roomState.players.w;
    const bP = roomState.players && roomState.players.b;
    S.white = { name: (wP && wP.name) || 'White', elo: (wP && wP.elo) || 600, isBot: false, botId: null };
    S.black = { name: (bP && bP.name) || 'Black', elo: (bP && bP.elo) || 600, isBot: false, botId: null };

    S.timeControl = roomState.timeControl || 'none';
    const rc = roomState.clock;
    if (rc && rc.enabled) {
      let wMs = rc.w;
      let bMs = rc.b;
      if (roomState.status === 'playing' && S.history.length >= 1 && rc.lastTs > 0) {
        const elapsed = Math.max(0, Date.now() - rc.lastTs);
        if (S.chess.turn() === 'w') wMs = Math.max(0, wMs - elapsed);
        else bMs = Math.max(0, bMs - elapsed);
      }
      S.clock = { enabled: true, w: wMs, b: bMs, inc: rc.inc || 0, last: Date.now(), timer: null };
    } else {
      setupClock('none');
    }

    if (roomState.status === 'ended' && roomState.result) {
      S.gameOver = true;
      S.result = roomState.result;
      S.termination = roomState.termination || 'resign';
    }

    syncAnalysisVisibility();
    buildBoard();
    render();
    renderMoveList();
    renderPlayers();
    sound('start');

    if (S.gameOver) {
      endGame(S.result, S.termination);
    } else {
      startTurn();
    }
  }

  function applyRemoteOnlineMsg(msg) {
    if (!S.online.active || msg.gameSeq !== S.online.gameSeq) return;
    if (msg.clock && msg.clock.enabled && S.clock.enabled) {
      S.clock.w = msg.clock.w;
      S.clock.b = msg.clock.b;
      S.clock.last = Date.now();
    }
    if (msg.type === 'move' && msg.move) {
      const mv = msg.move;
      if (mv.color === S.playerColor && S.history.length >= mv.ply) {
        renderPlayers();
        return;
      }
      playerMove(Engine.parseUci(mv.uci), true, true);
      if (msg.status === 'ended' && !S.gameOver && msg.result) {
        endGame(msg.result, msg.termination || 'checkmate');
      }
      return;
    }
    if (msg.type === 'game_over' && !S.gameOver && msg.result) {
      endGame(msg.result, msg.termination || 'resign');
    }
  }

  async function handleNewGameClick() {
    if (checkPausedBlock()) return;
    if (S.mode === 'puzzle') {
      renderPuzzleFilter();
      renderPuzzleList();
      openModal('modal-puzzles');
      return;
    }
    if (S.online.active) {
      if (!S.gameOver && !S.review.active) {
        if (!(await askConfirm(T('online.leaveConfirm')))) return;
        disconnectOnlineSession();
        openOnlineModal('create');
        return;
      }
      if (window.OnlineClient && OnlineClient.isConnected() && S.online.opponentConnected) {
        const oppColor = S.playerColor === 'w' ? 'b' : 'w';
        const oppName = playerLabel(oppColor === 'w' ? S.white : S.black).name;
        OnlineClient.requestRematch();
        toast(T('online.rematchSent', { name: oppName }));
        sound('confirm');
      } else {
        disconnectOnlineSession();
        toast(T('online.rematchUnavailable'), true);
        openOnlineModal('create');
      }
      return;
    }
    openSetupModal(S.setup.mode);
  }

  function readOnlinePlayerInputs() {
    const nameEl = $('online-player-name');
    const eloEl = $('online-player-elo');
    const name = String(nameEl ? nameEl.value : '').trim().slice(0, 24);
    if (!name) {
      toast(T('online.errName'), true);
      sound('error');
      if (nameEl) nameEl.focus();
      return null;
    }
    const elo = Math.max(100, Math.min(3500, parseInt(eloEl ? eloEl.value : 600, 10) || 600));
    const cur = YStorage.getProfile();
    YStorage.saveProfile({ p1: { name, elo }, p2: cur.p2, onboarded: true });
    return { name, elo };
  }

  function initOnlineClientHandlers() {
    if (!window.OnlineClient) return;
    OnlineClient.setHandlers({
      onRoomState(msg) {
        const st = msg.state;
        if (!st) return;
        const sess = OnlineClient.getSession();
        if (st.status === 'waiting') {
          const inviteUrl = sess.inviteUrl || '';
          if ($('online-room-code')) $('online-room-code').textContent = sess.roomId || st.roomId;
          if ($('online-invite-url')) {
            $('online-invite-url').value = inviteUrl;
            $('online-invite-url').scrollLeft = $('online-invite-url').scrollWidth;
          }
          if ($('btn-online-copy')) $('btn-online-copy').disabled = !inviteUrl;
          if ($('online-waiting-box')) $('online-waiting-box').classList.remove('hidden');
          setOnlineLobbyStatus('online-wait-status', T('online.waiting'), false);
        } else if (st.status === 'playing' || st.status === 'ended') {
          startOnlineGameFromRoomState(st, msg.yourColor);
        }
      },
      onGameStart(st, yourColor) {
        startOnlineGameFromRoomState(st, yourColor);
        const oppColor = yourColor === 'w' ? 'b' : 'w';
        const oppName = (st.players && st.players[oppColor] && st.players[oppColor].name) || '';
        toast(T('online.connected', { room: st.roomId, opp: oppName }));
      },
      onMove(msg) {
        applyRemoteOnlineMsg(msg);
      },
      onGameOver(msg) {
        applyRemoteOnlineMsg(msg);
      },
      onOpponentStatus(msg) {
        if (!S.online.active || msg.color === S.playerColor) return;
        S.online.opponentConnected = !!msg.connected;
        syncOnlineBanner();
        const oppName = msg.name || playerLabel((S.playerColor === 'w' ? S.black : S.white)).name;
        toast(T(msg.connected ? 'online.oppReconnected' : 'online.oppDisconnected', { name: oppName }), !msg.connected);
      },
      onOpponentLeft(msg) {
        if (!S.online.active || msg.color === S.playerColor) return;
        S.online.opponentConnected = false;
        syncOnlineBanner();
        toast(T('online.oppLeft', { name: msg.name || '' }), true);
      },
      onRematchSent() {
        S.online.rematchPending = true;
      },
      onRematchOffer(msg) {
        closeModal('modal-gameover');
        const txt = $('rematch-text');
        if (txt) txt.textContent = T('online.rematchOffer', { name: msg.fromName || '' });
        openModal('modal-rematch');
      },
      onRematchDeclined(msg) {
        S.online.rematchPending = false;
        toast(T('online.rematchDeclined', { name: msg.byName || '' }), true);
        sound('cancel');
      },
      onRematchUnavailable() {
        S.online.opponentConnected = false;
        syncOnlineBanner();
        toast(T('online.rematchUnavailable'), true);
      },
      onRematchStart(msg) {
        if (!msg || !msg.state) return;
        startOnlineGameFromRoomState(msg.state, msg.yourColor);
        toast(T('online.rematchStarted', { color: sideName(msg.yourColor) }));
      },
      onError(errCode) {
        if (errCode === 'connect_failed' || errCode === 'connection_lost') {
          setOnlineLobbyStatus('online-join-status', T('online.errConnect'), true);
          setOnlineLobbyStatus('online-wait-status', T('online.errConnect'), true);
          toast(T('online.errConnect'), true);
        }
      }
    });
  }

  async function newGame(opts) {
    opts = opts || {};
    if (S.history.length && !S.gameOver && ['bot', 'pvp'].indexOf(S.mode) >= 0 && !opts.force) {
      if (!(await askConfirm(T('alert.confirmNew')))) return;
    }
    closeModal('modal-setup');
    closeModal('modal-gameover');
    resetCommon();
    showGameScreen();

    const profile = YStorage.getProfile();
    const mode = opts.mode || S.setup.mode;
    S.mode = mode;
    S.chess = new Chess();
    S.startFen = Engine.START_FEN;
    setupClock(opts.timeControl || els.tcSelect.value);
    if (mode === 'bot') {
      const bot = Bots.get(opts.botId || S.setup.botId);
      S.bot = bot;
      let color = opts.color || S.setup.color;
      if (color === 'random') color = Math.random() < 0.5 ? 'w' : 'b';
      S.playerColor = color;
      const human = { name: profile.p1.name, elo: profile.p1.elo, isBot: false, botId: null };
      const botP = { name: bot.name.en, elo: bot.elo, isBot: true, botId: bot.id };
      S.white = color === 'w' ? human : botP;
      S.black = color === 'w' ? botP : human;
      S.orientation = color;
      YStorage.saveSettings({ lastBot: bot.id, lastColor: opts.color || S.setup.color, timeControl: S.timeControl });
      renderBotCard();
      botSay('greet');
    } else {
      S.bot = null;
      S.playerColor = 'both';
      const p1Input = $('pvp-player1-name');
      const p2Input = $('pvp-player2-name');
      const rawTop = String(p1Input ? p1Input.value : '').trim().slice(0, 24);
      const rawBot = String(p2Input ? p2Input.value : '').trim().slice(0, 24);
      S.setup.pvpP2Name = rawBot;
      const topPlayer = { name: rawTop || profile.p1.name || 'Player 1', elo: profile.p1.elo, isBot: false, botId: null, slot: 'p1' };
      const botPlayer = { name: rawBot || profile.p2.name || 'Player 2', elo: profile.p2.elo, isBot: false, botId: null, slot: 'p2' };
      if (S.setup.pvpTopColor === 'b') {
        S.white = botPlayer;
        S.black = topPlayer;
      } else {
        S.white = topPlayer;
        S.black = botPlayer;
      }
      S.orientation = 'w';
      YStorage.saveSettings({ timeControl: S.timeControl });
      renderBotCard();
    }
    syncAnalysisVisibility();
    buildBoard();
    render();
    renderMoveList();
    sound('start');
    startTurn();
  }

  function takeback() {
    if (checkPausedBlock()) return;
    if (S.mode === 'puzzle') { puzzleRetry(); return; }
    if (['bot', 'pvp'].indexOf(S.mode) < 0 || !S.history.length || S.review.active) { toast(T('alert.takebackNA')); return; }
    if (S.gameOver && (S.termination === 'resign' || S.termination === 'timeout')) { toast(T('alert.takebackNA')); return; }
    S.moveToken++;
    Engine.cancelAnalysis('live');
    exitPreview(true);
    let n = 1;
    if (S.mode === 'bot') {
      const last = S.history[S.history.length - 1];
      n = last.color === S.playerColor ? 1 : 2;
      if (S.history.length < n) n = S.history.length;
      if (n === 1 && last.color !== S.playerColor) { toast(T('alert.takebackNA')); return; }
    }
    let lastUndone = null;
    for (let i = 0; i < n; i++) {
      lastUndone = S.chess.undo();
      S.history.pop();
    }
    if (lastUndone) {
      S.pendingAnims = [{ from: lastUndone.to, to: lastUndone.from }];
    }
    if (S.gameOver) { S.gameOver = false; S.result = null; S.termination = null; closeModal('modal-gameover'); }
    S.selected = null; S.legal = []; clearArrows();
    S.coach = { entry: null, optimalShown: false };
    resetCoach();
    if (S.mode === 'bot') botSay('takeback');
    sound('cancel');
    render(); renderMoveList();
    startTurn();
  }

  async function resign() {
    if (checkPausedBlock()) return;
    if (['bot', 'pvp', 'online'].indexOf(S.mode) < 0 || S.gameOver) return;
    if (!(await askConfirm(T('alert.confirmResign')))) return;
    if (S.mode === 'online') {
      if (window.OnlineClient && OnlineClient.isConnected()) {
        OnlineClient.sendResign();
      } else {
        endGame(S.playerColor === 'w' ? '0-1' : '1-0', 'resign');
      }
      return;
    }
    const loser = S.mode === 'bot' ? S.playerColor : S.chess.turn();
    endGame(loser === 'w' ? '0-1' : '1-0', 'resign');
  }

  function flip() {
    if (checkPausedBlock()) return;
    S.orientation = S.orientation === 'w' ? 'b' : 'w';
    buildBoard(); render();
    sound('click');
  }

  /* ------------------------------------------------------------------
     Live Coach & Collapsible Move Analysis
     ------------------------------------------------------------------ */
  function buildCtx(entry, before, after) {
    const idx = S.history.indexOf(entry);
    const uciHistory = S.history.slice(0, idx + 1).map(h => h.uci);
    return {
      fenBefore: entry.fenBefore, uci: entry.uci, san: entry.san, color: entry.color, ply: entry.ply,
      before, after, uciHistory, startFen: S.startFen
    };
  }

  async function coachEvaluate(entry) {
    if (!entry) return;
    if (S.mode === 'bot' && entry.color !== S.playerColor) return;
    S.coach.entry = entry;
    S.coach.optimalShown = false;
    els.coachBadge.className = 'cls-badge cls-none';
    els.coachBadge.textContent = '…';
    S.coachFn = () => T('coach.thinking', { move: entry.san });
    renderCoachText();
    els.btnOptimal.classList.add('hidden');
    els.btnCoachTakeback.classList.add('hidden');
    els.coachBest.classList.add('hidden');
    const before = await Engine.analyze(entry.fenBefore, { multiPV: 3, tag: 'coach', priority: 'normal' });
    const after = await Engine.analyze(entry.fenAfter, { multiPV: 3, tag: 'coach', priority: 'normal' });
    if (!before || !after || S.history.indexOf(entry) < 0) return;
    entry.ctx = buildCtx(entry, before, after);
    entry.cls = Engine.classifyMove(entry.ctx);
    if (S.coach.entry !== entry) { renderMoveList(); return; }
    renderCoach();
    updateEvalBar(after);
    renderMoveList();
    render();
    const cls = entry.cls.cls;
    if (cls === 'blunder') { sound('blunder'); glitchBoard(); if (S.mode === 'bot') botSay('playerBlunder'); }
    else if (cls === 'mistake') { sound('error'); if (S.mode === 'bot' && Math.random() < 0.5) botSay('playerBlunder'); }
    else if (cls === 'brilliant' || cls === 'great') { sound('brilliant'); if (S.mode === 'bot') botSay('playerGoodMove'); }
    // mood lines based on eval
    if (S.mode === 'bot') {
      const botSign = S.playerColor === 'w' ? -1 : 1;
      const ev = botSign * after.cpWhite;
      const mood = ev > 300 ? 'botWinning' : ev < -300 ? 'botLosing' : null;
      if (mood && mood !== S.lastBotMood && cls !== 'blunder') { S.lastBotMood = mood; setTimeout(() => botSay(mood), 900); }
    }
  }

  function glitchBoard() {
    els.board.classList.remove('glitch'); void els.board.offsetWidth; els.board.classList.add('glitch');
  }

  function resetCoach() {
    els.coachBadge.className = 'cls-badge cls-none';
    els.coachBadge.innerHTML = '—';
    els.coachEval.textContent = '0.00';
    if (els.coachSource) els.coachSource.textContent = '';
    els.coachBest.classList.add('hidden');
    els.btnOptimal.classList.add('hidden');
    els.btnCoachTakeback.classList.add('hidden');
    S.coachFn = null;
    renderCoachText();
  }
  function renderCoachText() {
    els.coachText.textContent = S.coachFn ? S.coachFn() : T(S.liveEval ? 'coach.idle' : 'coach.off');
  }
  function renderCoach(customTextFn) {
    const entry = S.coach.entry;
    if (!entry || !entry.cls) { renderCoachText(); return; }
    const c = entry.cls;
    els.coachBadge.className = 'cls-badge cls-' + c.cls + ' pop';
    els.coachBadge.innerHTML = I18N.CLASS_SYMBOL[c.cls] + '<small>' + (I18N.dict.en['cls.' + c.cls] || I18N.classLabel(c.cls)) + '</small>';
    const a = entry.ctx.after;
    els.coachEval.textContent = Engine.formatEval(a.cpWhite, a.mate);
    if (els.coachSource) els.coachSource.textContent = '';
    S.coachFn = customTextFn || (() => Engine.comment(entry.ctx, entry.cls, { hideBest: !S.review.active }));
    renderCoachText();
    if (S.review.active) {
      els.coachBest.classList.add('hidden');
      els.btnOptimal.classList.add('hidden');
      els.btnCoachTakeback.classList.add('hidden');
      return;
    }
    const suboptimal = !c.isBest && ['good', 'inaccuracy', 'mistake', 'blunder'].indexOf(c.cls) >= 0;
    els.btnOptimal.classList.toggle('hidden', !suboptimal);
    els.btnOptimal.textContent = T(S.coach.optimalShown ? 'btn.hideOptimal' : 'btn.showOptimal');
    els.btnCoachTakeback.classList.toggle('hidden', !(suboptimal && S.coach.optimalShown && S.mode !== 'puzzle'));
    if (S.coach.optimalShown) {
      els.coachBest.classList.remove('hidden');
      const mv = Engine.describeMove(entry.fenBefore, c.bestUci);
      const bestEval = Engine.formatEval(entry.ctx.before.cpWhite, entry.ctx.before.mate);
      const playedEval = Engine.formatEval(a.cpWhite, a.mate);
      const bestExplain = (window.Commentary && typeof window.Commentary.explainBest === 'function')
        ? window.Commentary.explainBest(entry.ctx)
        : T('coach.optimalIs', { move: mv });
      els.coachBest.textContent = bestExplain + ' ' + T('b.whyBetter', { move: c.bestSan, eval: bestEval, played: playedEval });
    } else {
      els.coachBest.classList.add('hidden');
    }
  }

  function showOptimal() {
    if (checkPausedBlock()) return;
    const entry = S.coach.entry;
    if (!entry || !entry.cls || !entry.cls.bestUci) return;
    if (S.coach.optimalShown) { exitPreview(); return; }
    S.coach.optimalShown = true;
    S.viewFen = entry.fenBefore;
    S.selected = null; S.legal = [];
    sound('confirm');
    const best = entry.cls.bestUci;
    const isRed = entry.cls.cls === 'blunder';
    drawArrows([
      { from: entry.uci.slice(0, 2), to: entry.uci.slice(2, 4), color: isRed ? 'red' : 'orange', width: 11, opacity: 0.7 },
      { from: best.slice(0, 2), to: best.slice(2, 4), color: 'cyan' }
    ]);
    render();
    renderCoach();
  }
  function exitPreview(silent) {
    if (!S.viewFen || S.review.active) return;
    S.viewFen = null;
    S.coach.optimalShown = false;
    clearArrows();
    render();
    renderCoach();
    if (!silent) sound('cancel');
  }

  /* ------------------------------------------------------------------
     Bot roster & in-game bot banner
     ------------------------------------------------------------------ */
  function renderBotRoster() {
    const box = els.botRoster;
    if (!box) return;
    box.innerHTML = '';
    Bots.list.forEach(b => {
      const d = document.createElement('button');
      d.type = 'button';
      d.className = 'bot-chip' + (b.id === S.setup.botId ? ' active' : '');
      d.dataset.bot = b.id;
      d.innerHTML = '<div class="chip-portrait">' + Bots.portrait(b.id, 46) + '</div><div class="chip-name">' + I18N.pick(b.name) + '</div><div class="chip-elo">Elo ' + b.elo + '</div>';
      d.title = I18N.pick(b.title) + ' — ' + I18N.pick(b.desc);
      d.onclick = () => {
        S.setup.botId = b.id;
        sound('select');
        renderBotRoster();
      };
      box.appendChild(d);
    });
    const curBot = Bots.get(S.setup.botId);
    if (els.botSelectedDesc && curBot) {
      els.botSelectedDesc.textContent = I18N.pick(curBot.name) + ' (' + I18N.pick(curBot.title) + ' · Elo ' + curBot.elo + '): ' + I18N.pick(curBot.desc);
    }
  }

  function renderBotCard() {
    if (S.mode === 'bot' && S.bot) {
      const b = S.bot;
      els.botPortrait.innerHTML = Bots.portrait(b.id, 46);
      els.botName.textContent = I18N.pick(b.name);
      els.botElo.textContent = I18N.pick(b.title) + ' · Elo ' + b.elo;
      els.paneBot.classList.remove('hidden');
      els.botDialogue.classList.toggle('hostile', b.tier >= 5);
    } else {
      els.paneBot.classList.add('hidden');
    }
  }
  function botSay(trigger) {
    if (!S.bot) return;
    const id = S.bot.id;
    const variant = Math.random();
    S.botLineFn = () => Bots.say(id, trigger, { variant, name: playerLabel(S.playerColor === 'w' ? S.white : S.black).name });
    renderBotLine();
  }
  function renderBotLine() {
    if (!els.botDialogue) return;
    const t = els.botDialogue.querySelector('.dlg-text');
    if (t) t.textContent = S.botLineFn ? S.botLineFn() : '...';
  }

  /* ------------------------------------------------------------------
     Move list
     ------------------------------------------------------------------ */
  function renderMoveList() {
    const ol = els.moveList;
    if (!ol) return;
    ol.innerHTML = '';
    const startBlack = S.startFen.split(' ')[1] === 'b';
    const startNo = parseInt(S.startFen.split(' ')[5], 10) || 1;
    let i = 0, no = startNo;
    const items = S.history;
    const mk = (h, idx) => {
      const sp = document.createElement('span');
      sp.className = 'mv';
      const current = S.review.active ? S.review.index === idx + 1 : idx === items.length - 1;
      if (current) sp.classList.add('current');
      sp.textContent = h.san;
      if (h.cls && (S.review.active || S.liveEval)) {
        const tag = document.createElement('span');
        tag.className = 'mv-tag';
        tag.style.background = CLS_COLORS[h.cls.cls];
        tag.textContent = I18N.CLASS_SYMBOL[h.cls.cls] === 'BOOK' ? 'B' : (I18N.CLASS_SYMBOL[h.cls.cls] === 'GOOD' ? '' : I18N.CLASS_SYMBOL[h.cls.cls]);
        if (tag.textContent) sp.appendChild(tag);
      }
      sp.onclick = () => { if (S.review.active) reviewGo(idx + 1); };
      return sp;
    };
    const empty = () => { const s = document.createElement('span'); s.className = 'mv'; s.textContent = startBlack && i === 0 ? '…' : ''; return s; };
    while (i < items.length) {
      const li = document.createElement('li');
      const n = document.createElement('span'); n.className = 'mv-no'; n.textContent = no + '.';
      li.appendChild(n);
      if (i === 0 && startBlack) { li.appendChild(empty()); li.appendChild(mk(items[0], 0)); i = 1; }
      else {
        li.appendChild(mk(items[i], i));
        if (items[i + 1]) li.appendChild(mk(items[i + 1], i + 1)); else li.appendChild(empty());
        i += 2;
      }
      ol.appendChild(li);
      no++;
    }
    const cur = ol.querySelector('.current');
    if (cur) {
      const olRect = ol.getBoundingClientRect();
      const curRect = cur.getBoundingClientRect();
      if (curRect.bottom > olRect.bottom) {
        ol.scrollTop += (curRect.bottom - olRect.bottom);
      } else if (curRect.top < olRect.top) {
        ol.scrollTop -= (olRect.top - curRect.top);
      }
    }
  }

  /* ------------------------------------------------------------------
     Post-game review
     ------------------------------------------------------------------ */
  async function startReview(match) {
    if (match) {
      if (!loadMatch(match)) { toast(T('archive.importFail'), true); return; }
    }
    if (!S.history.length) { toast(T('review.needGame')); return; }
    closeModal('modal-gameover');
    closeModal('modal-load');
    showGameScreen();

    S.moveToken++;
    stopClock();
    Engine.cancelAnalysis();
    const token = ++S.review.token;
    S.review.active = true; S.review.ready = false;
    S.review.fens = [S.startFen].concat(S.history.map(h => h.fenAfter));
    S.review.index = S.history.length;
    S.viewFen = S.review.fens[S.review.index];
    S.selected = null; S.legal = [];
    if (S.annotMode) { S.annotMode = false; syncAnnotToggleUI(); }
    clearUserAnnotations();
    if (S.mode !== 'review') S.reviewFrom = S.mode;
    S.mode = 'review';
    S.coach.entry = null;
    resetCoach();
    S.coachFn = () => T('status.analyzing');
    renderCoachText();
    syncAnalysisVisibility();
    setStatus(() => T('status.analyzing'));
    renderBotCard();
    render(); renderMoveList();
    const n = S.review.fens.length;
    const analyses = new Array(n);
    els.reviewProgress.classList.remove('hidden');
    const fill = els.reviewProgress.querySelector('.rp-fill');
    const txt = els.reviewProgress.querySelector('.rp-text');
    for (let i = 0; i < n; i++) {
      fill.style.width = (i / n * 100) + '%';
      txt.textContent = T('review.analyzing', { i: i + 1, n });
      let a = await Engine.analyze(S.review.fens[i], { multiPV: 3, depth: Engine.profile.reviewDepth, movetime: Engine.profile.reviewMovetime, tag: 'review' });
      if (token !== S.review.token) return;
      if (!a) a = { fen: S.review.fens[i], source: 'mini', depth: 0, lines: [], bestUci: null, cpWhite: i ? analyses[i - 1].cpWhite : 0, mate: null };
      analyses[i] = a;
    }
    fill.style.width = '100%';
    els.reviewProgress.classList.add('hidden');
    S.history.forEach((h, j) => {
      h.ctx = buildCtx(h, analyses[j], analyses[j + 1]);
      h.cls = Engine.classifyMove(h.ctx);
    });
    S.review.analyses = analyses;
    S.review.summary = computeSummary();
    S.review.ready = true;
    sound('confirm');
    renderSummary();
    renderGraph();
    reviewGo(0);
    if (els.reviewComment) els.reviewComment.classList.add('hidden');
    try { const rec = buildMatchRecord(); YStorage.saveMatch(rec); S.matchId = rec.id; renderArchive(); } catch (e) { /* */ }
  }

  function computeSummary() {
    const sum = { w: { acc: 0, n: 0, counts: {} }, b: { acc: 0, n: 0, counts: {} } };
    S.history.forEach(h => {
      if (!h.cls) return;
      const s = sum[h.color];
      s.acc += h.cls.accuracy; s.n++;
      s.counts[h.cls.cls] = (s.counts[h.cls.cls] || 0) + 1;
    });
    ['w', 'b'].forEach(c => { sum[c].accuracy = sum[c].n ? Math.round(sum[c].acc / sum[c].n * 10) / 10 : 0; });
    return sum;
  }

  function renderSummary() {
    const s = S.review.summary;
    if (!s) { els.reviewSummary.classList.add('hidden'); return; }
    const order = ['brilliant', 'great', 'best', 'book', 'good', 'inaccuracy', 'mistake', 'blunder'];
    const side = (c) => {
      const p = playerLabel(c === 'w' ? S.white : S.black);
      let counts = '';
      order.forEach(k => {
        counts += '<span><b style="color:' + CLS_COLORS[k] + '">' + I18N.CLASS_SYMBOL[k] + '</b> ' + (s[c].counts[k] || 0) + '</span>';
      });
      return '<div class="rs-side"><h4>' + sideName(c).toUpperCase() + ' · ' + escapeHtml(p.name) + (p.elo ? ' (' + p.elo + ')' : '') + '</h4>' +
        '<div class="field-label" style="margin:2px 0">' + T('review.accuracy') + '</div><div class="rs-acc">' + s[c].accuracy.toFixed(1) + '%</div>' +
        '<div class="rs-counts">' + counts + '</div></div>';
    };
    els.reviewSummary.innerHTML = side('w') + side('b');
    els.reviewSummary.classList.remove('hidden');
  }

  function renderGraph() {
    const svg = els.evalGraph;
    const a = S.review.analyses;
    if (!a || !a.length) { svg.classList.add('hidden'); return; }
    svg.classList.remove('hidden');
    const n = a.length - 1 || 1;
    const W = 300, H = 80;
    const pts = a.map((x, i) => [i / n * W, H - Engine.winPercent(x.cpWhite) / 100 * H]);
    let area = 'M0,' + H + ' ' + pts.map(p => 'L' + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + ' L' + W + ',' + H + ' Z';
    let html = '<path d="' + area + '" fill="#EFECE6" opacity="0.9"/>';
    html += '<line x1="0" y1="40" x2="300" y2="40" stroke="#7A7567" stroke-dasharray="3 3" stroke-width="0.6"/>';
    S.history.forEach((h, j) => {
      if (h.cls && h.cls.critical) {
        const p = pts[j + 1];
        html += '<rect x="' + (p[0] - 2.2) + '" y="' + (p[1] - 2.2) + '" width="4.4" height="4.4" fill="' + CLS_COLORS[h.cls.cls] + '" stroke="#3B3831" stroke-width="0.5" transform="rotate(45 ' + p[0] + ' ' + p[1] + ')"/>';
      }
    });
    const ci = S.review.index / n * W;
    html += '<line id="graph-cursor" x1="' + ci + '" y1="0" x2="' + ci + '" y2="80" stroke="#2B8C84" stroke-width="1.5"/>';
    svg.innerHTML = html;
  }

  function reviewGo(index) {
    if (!S.review.active) return;
    const n = S.review.fens.length - 1;
    const prevIndex = S.review.index;
    index = Math.max(0, Math.min(n, index));
    S.review.index = index;
    S.viewFen = S.review.fens[index];

    if (index === prevIndex + 1 && index > 0) {
      const h = S.history[index - 1];
      S.pendingAnims = [{ from: h.uci.slice(0, 2), to: h.uci.slice(2, 4) }];
    } else if (index === prevIndex - 1 && prevIndex > 0) {
      const h = S.history[prevIndex - 1];
      S.pendingAnims = [{ from: h.uci.slice(2, 4), to: h.uci.slice(0, 2) }];
    }

    const arrows = [];
    let commentFn;
    if (index > 0) {
      const h = S.history[index - 1];
      if (h.cls) {
        const isRed = h.cls.cls === 'blunder';
        arrows.push({ from: h.uci.slice(0, 2), to: h.uci.slice(2, 4), color: isRed ? 'red' : 'orange', width: 11, opacity: 0.7 });
        if (!h.cls.isBest && h.cls.bestUci) arrows.push({ from: h.cls.bestUci.slice(0, 2), to: h.cls.bestUci.slice(2, 4), color: 'cyan' });
        const moveNo = Math.ceil((h.ply + (S.startFen.split(' ')[1] === 'b' ? 1 : 0)) / 2) + (parseInt(S.startFen.split(' ')[5], 10) || 1) - 1;
        commentFn = () => {
          const head = T('review.moveHeader', { no: moveNo, dots: h.color === 'w' ? '.' : '...', san: h.san });
          return head + ' — ' + Engine.comment(h.ctx, h.cls);
        };
        if (h.cls.cls === 'blunder') sound('blunder'); else if (h.cls.cls === 'brilliant') sound('brilliant'); else sound(h.captured ? 'capture' : 'move');
        updateEvalBar(h.ctx.after);
      } else {
        commentFn = () => h.san;
        sound('move');
      }
    } else {
      commentFn = () => T('review.start') + (S.review.ready ? ' ' + T('review.done') : '');
      if (S.review.analyses) updateEvalBar(S.review.analyses[0]);
    }
    S.reviewCommentFn = commentFn;
    if (els.reviewComment) els.reviewComment.classList.add('hidden');
    S.arrows = arrows;
    setStatus(() => T('status.reviewing', { ply: S.review.index, total: S.review.fens.length - 1 }));
    render();
    renderMoveList();
    const cur = $('graph-cursor');
    if (cur) { const x = index / (n || 1) * 300; cur.setAttribute('x1', x); cur.setAttribute('x2', x); }
    if (index > 0 && S.history[index - 1].cls) {
      S.coach.entry = S.history[index - 1];
      S.coach.optimalShown = false;
      renderCoach(commentFn);
    } else {
      S.coach.entry = null;
      S.coach.optimalShown = false;
      els.coachBadge.className = 'cls-badge cls-none';
      els.coachBadge.innerHTML = '—';
      const a0 = (index > 0 && S.review.analyses && S.review.analyses[index]) || (S.review.analyses && S.review.analyses[0]);
      els.coachEval.textContent = a0 ? Engine.formatEval(a0.cpWhite, a0.mate) : '0.00';
      S.coachFn = commentFn;
      renderCoachText();
      els.btnOptimal.classList.add('hidden');
      els.btnCoachTakeback.classList.add('hidden');
      els.coachBest.classList.add('hidden');
    }
  }

  function nextCritical() {
    if (!S.review.active) { toast(T('review.needGame')); return; }
    if (!S.review.ready) return;
    for (let j = S.review.index + 1; j <= S.history.length; j++) {
      const h = S.history[j - 1];
      if (h.cls && h.cls.critical) { reviewGo(j); return; }
    }
    toast(T('review.noCritical'));
  }

  function exitReview() {
    S.review.active = false;
    S.review.token++;
    S.viewFen = null;
    S.arrows = [];
    syncAnalysisVisibility();
  }

  /* ------------------------------------------------------------------
     Match records (save / export / import)
     ------------------------------------------------------------------ */
  function buildMatchRecord() {
    const c = new Chess();
    if (S.startFen !== Engine.START_FEN) c.load(S.startFen);
    S.history.forEach(h => c.move(Engine.parseUci(h.uci)));
    const w = playerLabel(S.white), b = playerLabel(S.black);
    const ts = S.matchTimestamp || new Date().toISOString();
    const d = new Date(ts);
    c.header('Event', 'Standard Chess Match', 'Site', 'Local', 'Date',
      d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0'),
      'White', w.name, 'Black', b.name, 'WhiteElo', String(w.elo || ''), 'BlackElo', String(b.elo || ''),
      'Result', S.result || '*', 'TimeControl', S.timeControl || 'none');
    const mode = S.mode === 'review' ? (S.reviewFrom || S.importedMode || 'bot') : S.mode;
    const acc = S.review.summary ? { white: S.review.summary.w.accuracy, black: S.review.summary.b.accuracy } : null;
    const rec = {
      format: 'yorha-chess-match', version: 1,
      id: S.matchId || ('m_' + Date.now()),
      timestamp: ts,
      mode,
      timeControl: S.timeControl || 'none',
      white: { name: w.name, elo: w.elo, isBot: !!(S.white && S.white.isBot), botId: S.white ? S.white.botId : null },
      black: { name: b.name, elo: b.elo, isBot: !!(S.black && S.black.isBot), botId: S.black ? S.black.botId : null },
      botTier: S.bot ? { id: S.bot.id, tier: S.bot.tier, elo: S.bot.elo } : (S.importedBotTier || null),
      result: S.result || '*',
      termination: S.termination || null,
      startFen: S.startFen,
      pgn: c.pgn(),
      fenHistory: [S.startFen].concat(S.history.map(h => h.fenAfter)),
      moves: S.history.map(h => ({ ply: h.ply, san: h.san, uci: h.uci, color: h.color })),
      evaluations: S.history.map(h => h.cls ? {
        ply: h.ply, cpWhite: h.cls.evalAfter, mate: h.ctx && h.ctx.after ? h.ctx.after.mate : null,
        bestUci: h.cls.bestUci, bestSan: h.cls.bestSan, classification: h.cls.cls, cpl: h.cls.cpl, winDrop: h.cls.winDrop
      } : { ply: h.ply }),
      accuracy: acc,
      favorite: S.matchFavorite || false,
      lang: I18N.lang
    };
    rec.title = S.matchTitle || YStorage.formatMatchDefaultTitle(rec);
    return rec;
  }

  function loadMatch(match) {
    try {
      resetCommon();
      const c = new Chess();
      const start = match.startFen || match.initialFen || Engine.START_FEN;
      if (start !== Engine.START_FEN && !c.load(start)) return false;
      S.startFen = start;
      S.history = [];
      for (const mv of match.moves || []) {
        const fenBefore = c.fen();
        const m = c.move(mv.uci ? Engine.parseUci(mv.uci) : mv.san);
        if (!m) return false;
        S.history.push({ ply: S.history.length + 1, san: m.san, uci: m.from + m.to + (m.promotion || ''), color: m.color, piece: m.piece, captured: m.captured || null, flags: m.flags, fenBefore, fenAfter: c.fen(), cls: null, ctx: null });
      }
      S.chess = c;
      S.white = match.white ? { name: match.white.name, elo: match.white.elo, isBot: !!match.white.isBot, botId: match.white.botId || null } : null;
      S.black = match.black ? { name: match.black.name, elo: match.black.elo, isBot: !!match.black.isBot, botId: match.black.botId || null } : null;
      if (S.white && S.white.isBot && !Bots.get(S.white.botId)) S.white.isBot = false;
      if (S.black && S.black.isBot && !Bots.get(S.black.botId)) S.black.isBot = false;
      S.bot = null;
      S.importedBotTier = match.botTier || null;
      S.importedMode = match.mode || 'bot';
      S.reviewFrom = match.mode || 'bot';
      S.result = match.result || '*';
      S.termination = match.termination || null;
      S.timeControl = match.timeControl || 'none';
      S.matchId = match.id || null;
      S.matchTimestamp = match.timestamp || new Date().toISOString();
      S.matchTitle = match.title || null;
      S.matchFavorite = !!match.favorite;
      S.gameOver = true;
      S.clock.enabled = false;
      S.mode = 'review';
      const humanBlack = S.black && !S.black.isBot && S.white && S.white.isBot;
      S.orientation = humanBlack ? 'b' : 'w';
      buildBoard();
      return true;
    } catch (e) { console.error(e); return false; }
  }

  async function saveCurrent() {
    if (!S.history.length) { toast(T('alert.noMoves')); return; }
    const draft = buildMatchRecord();
    const defaultName = S.matchTitle || YStorage.formatMatchDefaultTitle(draft);
    const entered = await askMatchName('archive.saveTitle', defaultName);
    if (entered === null) return;
    const finalName = String(entered || '').trim() || defaultName;
    S.matchTitle = finalName;
    S.matchFavorite = true;
    draft.title = finalName;
    draft.favorite = true;
    const saved = YStorage.saveMatch(draft);
    S.matchId = saved ? saved.id : draft.id;
    renderArchive();
    toast(T('archive.saved'));
    sound('confirm');
  }
  function exportCurrent() {
    if (!S.history.length) { toast(T('alert.noMoves')); return; }
    const rec = buildMatchRecord();
    const file = YStorage.exportMatch(rec);
    toast(T('archive.exported', { file }));
    sound('confirm');
  }
  async function importFile(file) {
    try {
      const match = await YStorage.importFile(file);
      toast(T('archive.imported'));
      startReview(match);
    } catch (e) {
      toast(T('archive.importFail'), true);
      sound('error');
    }
  }

  function renderArchive() {
    const ul = els.archiveList;
    if (!ul) return;
    const saves = YStorage.listSaves();
    ul.innerHTML = '';
    if (!saves.length) { ul.innerHTML = '<li class="archive-empty">' + T('archive.empty') + '</li>'; return; }
    saves.forEach(m => {
      const li = document.createElement('li');
      const d = new Date(m.timestamp);
      const displayTitle = m.title || YStorage.formatMatchDefaultTitle(m);
      li.innerHTML = '<div class="ar-title">' + (m.favorite ? '<span class="ar-fav">★</span> ' : '') +
        escapeHtml(displayTitle) + '</div>' +
        '<div class="ar-meta">' + d.toLocaleString(I18N.lang === 'vi' ? 'vi-VN' : 'en-US') + ' · ' + T('mode.' + (m.mode === 'pvp' ? 'pvp' : m.mode === 'online' ? 'online' : m.mode === 'puzzle' ? 'puzzle' : m.mode === 'study' ? 'study' : 'bot')) +
        ' · ' + (m.result || '*') + ' · ' + T('archive.moves', { n: (m.moves || []).length }) +
        (m.accuracy ? ' · ' + m.accuracy.white + '% / ' + m.accuracy.black + '%' : '') + '</div>' +
        '<div class="ar-actions"></div>';
      const act = li.querySelector('.ar-actions');
      const mkBtn = (label, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tool-btn';
        b.textContent = label;
        b.onclick = fn;
        act.appendChild(b);
      };
      mkBtn(T('btn.load'), () => { startReview(YStorage.getMatch(m.id)); });
      mkBtn(T('btn.rename'), async () => {
        const curName = m.title || YStorage.formatMatchDefaultTitle(m);
        const nextName = await askMatchName('archive.renameTitle', curName);
        if (nextName === null) return;
        const renamed = YStorage.renameMatch(m.id, nextName);
        if (renamed && S.matchId === m.id) S.matchTitle = renamed.title;
        renderArchive();
        toast(T('archive.renamed'));
        sound('confirm');
      });
      mkBtn(T('btn.export'), () => { const f = YStorage.exportMatch(YStorage.getMatch(m.id)); toast(T('archive.exported', { file: f })); });
      mkBtn(T(m.favorite ? 'btn.unfavorite' : 'btn.favorite'), () => { YStorage.toggleFavorite(m.id); renderArchive(); sound('click'); });
      mkBtn(T('btn.delete'), () => { YStorage.deleteMatch(m.id); renderArchive(); toast(T('archive.deleted')); sound('cancel'); });
      ul.appendChild(li);
    });
  }
  function escapeHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }

  /* ------------------------------------------------------------------
     Puzzles
     ------------------------------------------------------------------ */
  function puzzleById(id) { return (window.PUZZLES || []).find(p => p.id === id); }
  function filteredPuzzles() {
    const f = S.puzzleFilter;
    return (window.PUZZLES || []).filter(p => f === 'all' || p.cat === f || (p.cat + ':' + p.sub) === f);
  }

  function renderPuzzleFilter() {
    const sel = els.puzzleFilter;
    if (!sel) return;
    const all = window.PUZZLES || [];
    const cur = S.puzzleFilter;
    sel.innerHTML = '';
    const add = (v, label) => { const o = document.createElement('option'); o.value = v; o.textContent = label; sel.appendChild(o); };
    add('all', T('puzzle.all', { n: all.length }));
    (window.PUZZLE_CATEGORIES || []).forEach(cat => {
      if (!all.some(p => p.cat === cat.id)) return;
      add(cat.id, '■ ' + I18N.pick(cat.name));
      (cat.subs || []).forEach(s => {
        if (all.some(p => p.cat === cat.id && p.sub === s.id)) {
          add(cat.id + ':' + s.id, '   └ ' + I18N.pick(s.name));
        }
      });
    });
    const hasCur = [...sel.options].some(o => o.value === cur);
    if (!hasCur) S.puzzleFilter = 'all';
    sel.value = S.puzzleFilter;
    syncCustomSelect(sel);
  }

  function renderPuzzleList() {
    const ul = els.puzzleList;
    if (!ul) return;
    const solved = YStorage.getSolved();
    ul.innerHTML = '';
    const list = filteredPuzzles();
    let lastCat = null;
    list.forEach((p) => {
      if (p.cat !== lastCat) {
        lastCat = p.cat;
        const cat = (window.PUZZLE_CATEGORIES || []).find(c => c.id === p.cat);
        const g = document.createElement('li'); g.className = 'pz-group';
        g.textContent = cat ? I18N.pick(cat.name).toUpperCase() : p.cat;
        ul.appendChild(g);
      }
      const li = document.createElement('li');
      li.className = (solved[p.id] ? 'solved' : '') + (S.puzzle && S.puzzle.data.id === p.id ? ' active' : '');
      li.innerHTML = '<span class="pz-state">' + (solved[p.id] ? '✓' : '–') + '</span>' +
        '<span>' + escapeHtml(I18N.pick(p.title)) + '</span><span class="pz-rating">' + (p.rating || '') + '</span>';
      li.onclick = () => loadPuzzle(p.id, true);
      ul.appendChild(li);
    });
    const total = (window.PUZZLES || []).length;
    if (els.puzzleProgress) {
      els.puzzleProgress.textContent = T('puzzle.progress', { s: Object.keys(solved).filter(id => puzzleById(id)).length, n: total });
    }
    const act = ul.querySelector('li.active');
    if (act) act.scrollIntoView({ block: 'nearest' });
  }

  async function loadPuzzle(id, force) {
    const p = puzzleById(id);
    if (!p) return;
    if (!force && S.history.length && !S.gameOver && ['bot', 'pvp'].indexOf(S.mode) >= 0) {
      if (!(await askConfirm(T('alert.confirmNew')))) return;
    }
    closeModal('modal-puzzles');
    resetCommon();
    showGameScreen();

    S.mode = 'puzzle';
    S.chess = new Chess();
    if (!S.chess.load(p.fen)) { console.error('Bad puzzle FEN', p.id); return; }
    S.startFen = p.fen;
    setupClock('none');
    const color = S.chess.turn();
    S.puzzle = { data: p, step: 0, attempts: 0, solved: false, playerColor: color, canonical: null, feedback: null, busy: false, hintSq: null, assistStage: 'hint' };
    const profile = YStorage.getProfile();
    const human = { name: profile.p1.name, elo: profile.p1.elo, isBot: false, botId: null };
    const opp = { name: T('mode.puzzle'), elo: p.rating || '', isBot: false, botId: null };
    S.white = color === 'w' ? human : opp;
    S.black = color === 'w' ? opp : human;
    S.bot = null;
    S.orientation = color;
    renderBotCard();
    syncAnalysisVisibility();
    buildBoard();
    render(); renderMoveList();
    renderPuzzleInfo();
    renderPuzzleList();
    sound('start');
    setStatus(() => T('status.puzzle', { title: I18N.pick(p.title), color: sideName(color).toUpperCase() }));
    if (S.liveEval) prefetch();
  }

  function puzzleAssistLabel() {
    if (!S.puzzle) return T('btn.hint');
    if (S.puzzle.assistStage === 'solution') return T('btn.canonical');
    if (S.puzzle.assistStage === 'next') return T('btn.canonicalNext');
    return T('btn.hint');
  }

  function renderPuzzleInfo() {
    const box = els.puzzleInfo;
    if (!box) return;
    if (!S.puzzle) { box.innerHTML = '<div class="pz-meta">' + T('puzzle.select') + '</div>'; return; }
    const p = S.puzzle.data;
    const cat = (window.PUZZLE_CATEGORIES || []).find(c => c.id === p.cat);
    const sub = cat && (cat.subs || []).find(s => s.id === p.sub);
    let html = '<h3>' + escapeHtml(I18N.pick(p.title)) + '</h3>' +
      '<div class="pz-meta">' + (cat ? escapeHtml(I18N.pick(cat.name)) : '') + (sub ? ' / ' + escapeHtml(I18N.pick(sub.name)) : '') +
      ' · ' + T('puzzle.rating', { r: p.rating || '?' }) + (p.source ? ' · ' + T('puzzle.source', { s: escapeHtml(p.source) }) : '') + '</div>' +
      '<div class="pz-goal">▶ ' + escapeHtml(I18N.pick(p.goal)) + ' — ' + T('puzzle.toMove', { color: sideName(S.puzzle.playerColor) }) + '</div>';
    if (!S.puzzle.solved) {
      html += '<div class="pz-assist-row"><button id="btn-puzzle-assist" class="tool-btn pz-assist-btn" type="button">' +
        escapeHtml(puzzleAssistLabel()) + '</button></div>';
    }
    if (S.puzzle.feedback) {
      const fb = S.puzzle.feedback;
      html += '<div class="pz-feedback ' + fb.type + '">' + escapeHtml(fb.fn()) + '</div>';
    }
    if (S.puzzle.solved || (S.puzzle.canonical && S.puzzle.canonical.done)) {
      html += '<div class="y-sep"></div><div>' + escapeHtml(I18N.pick(p.explain)) + '</div>';
    }
    box.innerHTML = html;
    const assistBtn = box.querySelector('.pz-assist-btn');
    if (assistBtn) assistBtn.onclick = puzzleAssistAction;
  }

  function puzzleAssistAction() {
    if (checkPausedBlock()) return;
    if (S.mode !== 'puzzle' || !S.puzzle || S.puzzle.solved) return;
    if (S.puzzle.assistStage === 'hint') puzzleHint();
    else puzzleCanonical();
  }

  function puzzleFeedback(type, fn) { if (!S.puzzle) return; S.puzzle.feedback = { type, fn }; renderPuzzleInfo(); }

  async function puzzleOnMove(entry) {
    const pz = S.puzzle;
    const expected = pz.data.moves[pz.step];
    const ok = Engine.sameMove(entry.uci, expected) || S.chess.in_checkmate();
    if (S.liveEval) coachEvaluate(entry);
    if (!ok) {
      pz.attempts++;
      pz.busy = true;
      sound('error');
      glitchBoard();
      const san = entry.san;
      puzzleFeedback('bad', () => T('puzzle.wrong', { move: san }));
      await sleep(900);
      if (S.puzzle !== pz) return;
      const undone = S.chess.undo();
      S.history.pop();
      if (undone) S.pendingAnims = [{ from: undone.to, to: undone.from }];
      pz.busy = false;
      render(); renderMoveList();
      return;
    }
    pz.step++;
    pz.hintSq = null;
    pz.assistStage = 'hint';
    if (S.chess.in_checkmate() || pz.step >= pz.data.moves.length) { puzzleSolved(); return; }
    puzzleFeedback('ok', () => T('puzzle.correct'));
    sound('confirm');
    pz.busy = true;
    await sleep(450);
    if (S.puzzle !== pz) return;
    const reply = pz.data.moves[pz.step];
    const fenBefore = S.chess.fen();
    const m = S.chess.move(Engine.parseUci(reply));
    pz.busy = false;
    if (!m) { puzzleSolved(); return; }
    recordMove(m, fenBefore);
    moveSound(m);
    queueMoveAnimation(m);
    pz.step++;
    render(); renderMoveList();
    if (pz.step >= pz.data.moves.length) { puzzleSolved(); return; }
    if (S.liveEval) prefetch();
  }

  function puzzleSolved() {
    const pz = S.puzzle;
    pz.solved = true;
    pz.hintSq = null;
    pz.assistStage = 'hint';
    YStorage.markSolved(pz.data.id, pz.attempts + 1);
    sound('brilliant');
    puzzleFeedback('ok', () => T('puzzle.solved'));
    setStatus(() => T('puzzle.solved'));
    renderPuzzleList();
  }

  function puzzleHint() {
    if (checkPausedBlock()) return;
    if (S.mode !== 'puzzle' || !S.puzzle || S.puzzle.solved) return;
    const pz = S.puzzle;
    if (pz.canonical && pz.canonical.done) {
      S.moveToken++;
      S.chess = new Chess();
      S.chess.load(pz.data.fen);
      S.history = [];
      S.viewFen = null;
      S.selected = null;
      S.legal = [];
      S.arrows = [];
      pz.step = 0;
      pz.canonical = null;
    }
    const mv = pz.data.moves[pz.step];
    if (!mv) return;
    const sq = mv.slice(0, 2);
    const p = S.chess.get(sq);
    pz.hintSq = sq;
    pz.attempts++;
    pz.assistStage = 'solution';
    sound('click');
    puzzleFeedback('info', () => T('puzzle.hint', { piece: I18N.t('piece.pl.' + (p ? p.type : 'p')), square: sq }));
    render(); renderMoveList();
  }
  function puzzleRetry() {
    if (checkPausedBlock()) return;
    if (S.puzzle) loadPuzzle(S.puzzle.data.id, true);
  }
  function puzzleNext() {
    if (checkPausedBlock()) return;
    const list = filteredPuzzles();
    if (!list.length) return;
    const solved = YStorage.getSolved();
    let idx = S.puzzle ? list.findIndex(p => p.id === S.puzzle.data.id) : -1;
    for (let k = 1; k <= list.length; k++) {
      const p = list[(idx + k) % list.length];
      if (!solved[p.id] || k === list.length) { loadPuzzle(p.id, true); return; }
    }
    loadPuzzle(list[(idx + 1) % list.length].id, true);
  }

  function puzzleCanonical() {
    if (checkPausedBlock()) return;
    if (S.mode !== 'puzzle' || !S.puzzle) { if (filteredPuzzles().length) loadPuzzle(filteredPuzzles()[0].id, true); return; }
    const pz = S.puzzle;
    if (!pz.canonical || pz.canonical.done) {
      S.moveToken++;
      S.chess = new Chess(); S.chess.load(pz.data.fen);
      S.history = []; S.viewFen = null; S.selected = null; S.legal = [];
      pz.step = 0; pz.hintSq = null;
      pz.canonical = { i: 0, done: false };
    }
    const c = pz.canonical;
    const moves = pz.data.moves;
    if (c.i >= moves.length) { c.done = true; pz.assistStage = 'hint'; renderPuzzleInfo(); return; }
    const uci = moves[c.i];
    const fenBefore = S.chess.fen();
    const desc = Engine.describeMove(fenBefore, uci);
    const m = S.chess.move(Engine.parseUci(uci));
    if (!m) { c.done = true; pz.assistStage = 'hint'; renderPuzzleInfo(); return; }
    recordMove(m, fenBefore);
    moveSound(m);
    queueMoveAnimation(m);
    c.i++;
    const isPlayer = m.color === pz.playerColor;
    S.arrows = [{ from: m.from, to: m.to, color: isPlayer ? 'cyan' : 'orange' }];
    const i = c.i, n = moves.length;
    if (c.i >= moves.length) {
      c.done = true;
      pz.solved = false;
      pz.assistStage = 'hint';
    } else {
      pz.assistStage = 'next';
    }
    puzzleFeedback('info', () => T('puzzle.canonicalStep', { i, n, move: desc }) + (c.done ? ' — ' + T('puzzle.canonicalDone') : ''));
    render(); renderMoveList();
    if (S.liveEval) prefetch();
  }

  /* ------------------------------------------------------------------
     Custom NieR Dropdowns
     ------------------------------------------------------------------ */
  function syncCustomSelect(selectEl) {
    if (!selectEl || !selectEl.parentNode) return;
    let wrap = selectEl.parentNode;
    if (!wrap || !wrap.classList.contains('nier-select-wrap')) {
      wrap = document.createElement('div');
      wrap.className = 'nier-select-wrap';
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
      menu = document.createElement('div');
      menu.className = 'nier-select-menu hidden';
      wrap.appendChild(trigger);
      wrap.appendChild(menu);
      wrap._trigger = trigger;
      wrap._menu = menu;
      trigger.onclick = (e) => {
        e.stopPropagation();
        const wasOpen = !menu.classList.contains('hidden');
        document.querySelectorAll('.nier-select-menu').forEach(m => m.classList.add('hidden'));
        document.querySelectorAll('.nier-select-trigger').forEach(t => t.classList.remove('open'));
        if (!wasOpen) {
          menu.classList.remove('hidden');
          trigger.classList.add('open');
        }
        sound('click');
      };
    }
    if (!syncCustomSelect._docBound) {
      syncCustomSelect._docBound = true;
      document.addEventListener('click', (e) => {
        if (!e.target.closest('.nier-select-wrap')) {
          document.querySelectorAll('.nier-select-menu').forEach(m => m.classList.add('hidden'));
          document.querySelectorAll('.nier-select-trigger').forEach(t => t.classList.remove('open'));
        }
      });
    }
    const opts = Array.from(selectEl.options);
    const selectedOpt = opts[selectEl.selectedIndex] || opts[0];
    trigger.innerHTML = '<span>' + escapeHtml(selectedOpt ? selectedOpt.textContent : '') + '</span><i class="fas fa-chevron-down"></i>';
    menu.innerHTML = '';
    opts.forEach(opt => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nier-select-option' + (opt.value === selectEl.value ? ' active' : '');
      btn.textContent = opt.textContent;
      btn.onclick = (e) => {
        e.stopPropagation();
        selectEl.value = opt.value;
        selectEl.dispatchEvent(new Event('change', { bubbles: true }));
        menu.classList.add('hidden');
        trigger.classList.remove('open');
        sound('select');
        syncCustomSelect(selectEl);
      };
      menu.appendChild(btn);
    });
  }

  /* ------------------------------------------------------------------
     Modals, settings & profile
     ------------------------------------------------------------------ */
  function openModal(id) {
    const el = $(id);
    if (!el) return;
    el.classList.remove('hidden');
    sound('open');
  }
  function closeModal(id) {
    const el = $(id);
    if (!el) return;
    el.classList.add('hidden');
    if (id === 'modal-promo' && promoResolve) {
      const r = promoResolve;
      promoResolve = null;
      r(null);
    }
    if (id === 'modal-confirm' && confirmResolve) {
      const r = confirmResolve;
      confirmResolve = null;
      r(false);
    }
    if (id === 'modal-match-name' && matchNameResolve) {
      const r = matchNameResolve;
      matchNameResolve = null;
      r(null);
    }
  }

  function openProfile() {
    const p = YStorage.getProfile();
    $('pf-p1-name').value = p.p1.name; $('pf-p1-elo').value = p.p1.elo;
    $('pf-p2-name').value = p.p2.name; $('pf-p2-elo').value = p.p2.elo;
    openModal('modal-profile');
  }
  function saveProfile() {
    const clampElo = v => Math.max(100, Math.min(3500, parseInt(v, 10) || 800));
    const p = {
      p1: { name: ($('pf-p1-name').value || 'Player 1').trim().slice(0, 24) || 'Player 1', elo: clampElo($('pf-p1-elo').value) },
      p2: { name: ($('pf-p2-name').value || 'Player 2').trim().slice(0, 24) || 'Player 2', elo: clampElo($('pf-p2-elo').value) },
      onboarded: true
    };
    YStorage.saveProfile(p);
    if (S.mode === 'pvp') {
      if (S.white && !S.white.isBot) {
        const sW = S.white.slot === 'p2' ? p.p2 : p.p1;
        S.white.name = sW.name; S.white.elo = sW.elo;
      }
      if (S.black && !S.black.isBot) {
        const sB = S.black.slot === 'p1' ? p.p1 : p.p2;
        S.black.name = sB.name; S.black.elo = sB.elo;
      }
    } else if (S.mode !== 'online') {
      if (S.white && !S.white.isBot) { S.white.name = p.p1.name; S.white.elo = p.p1.elo; }
      if (S.black && !S.black.isBot) { S.black.name = p.p1.name; S.black.elo = p.p1.elo; }
    }
    closeModal('modal-profile');
    toast(T('profile.saved'));
    sound('confirm');
    renderPlayers();
  }

  function syncSettingsUI() {
    const s = YStorage.getSettings();
    document.querySelectorAll('#set-lang .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.lang === I18N.lang));
    if ($('set-bgm')) $('set-bgm').checked = s.bgm;
    if ($('set-bgm-volume')) $('set-bgm-volume').value = Math.round((s.bgmVolume != null ? s.bgmVolume : 0.35) * 100);
    $('set-audio').checked = s.audio;
    $('set-volume').value = Math.round(s.volume * 100);
    $('set-live').checked = S.liveEval;
    $('set-legal').checked = s.showLegal;
    $('set-coords').checked = s.showCoords;
    $('set-autoflip').checked = s.autoFlip;
    $('opt-autoflip').checked = s.autoFlip;
    $('set-cloud').checked = s.cloudEval;
    els.board.classList.toggle('no-coords', !s.showCoords);
    els.btnLang.textContent = I18N.lang === 'vi' ? 'VI' : 'EN';
    if (els.btnBgm) els.btnBgm.innerHTML = '<i class="fas fa-music"></i> ' + (s.bgm ? 'ON' : 'OFF');
    els.btnAudio.innerHTML = '<i class="fas ' + (s.audio ? 'fa-volume-up' : 'fa-volume-mute') + '"></i> ' + (s.audio ? 'ON' : 'OFF');
    const tg = els.toggleLive;
    tg.classList.toggle('on', S.liveEval);
    tg.setAttribute('aria-pressed', S.liveEval);
    tg.querySelector('.tg-state').textContent = S.liveEval ? '[ON]' : '[OFF]';
    syncAnalysisVisibility();
    renderEngineInfo();
    if (window.Study && Study.syncSettingsUI) Study.syncSettingsUI();
  }
  function renderEngineInfo() {
    const p = Engine.profile;
    $('engine-info').textContent = T('settings.engine', {
      engine: (Engine.kind || '...').toUpperCase(), device: T(Engine.isMobile ? 'settings.mobile' : 'settings.desktop'),
      threads: p.threads, depth: p.depth, movetime: p.movetime
    });
  }

  function setLiveEval(on) {
    S.liveEval = !!on;
    YStorage.saveSettings({ liveEval: S.liveEval });
    syncSettingsUI();
    sound(on ? 'confirm' : 'cancel');
    if (!on) {
      Engine.cancelAnalysis('prefetch');
      Engine.cancelAnalysis('coach');
      exitPreview(true);
      if (!S.review.active) resetEvalBar();
      renderCoachText();
    } else if (!S.review.active) {
      // Evaluate the latest move or current position immediately when toggled ON at any moment
      const last = S.history[S.history.length - 1];
      const canCoachLast = !!(last && (S.mode !== 'bot' || last.color === S.playerColor));
      if (canCoachLast && !last.cls) {
        coachEvaluate(last);
      } else if (canCoachLast && last.cls) {
        S.coach.entry = last;
        renderCoach();
        if (last.ctx && last.ctx.after) updateEvalBar(last.ctx.after);
        else prefetch();
      } else {
        if (!S.coach.entry && els.coachBadge) {
          els.coachBadge.className = 'cls-badge cls-none';
          els.coachBadge.innerHTML = '—';
        }
        prefetch();
      }
    }
    render();
    renderMoveList();
  }

  function syncAnnotToggleUI(previewColor) {
    const tg = els.toggleAnnot;
    if (!tg) return;
    const colKey = USER_ANNOT_COLORS[previewColor] ? previewColor : (USER_ANNOT_COLORS[S.annotColor] ? S.annotColor : 'yellow');
    tg.classList.toggle('on', !!S.annotMode);
    tg.setAttribute('aria-pressed', S.annotMode ? 'true' : 'false');
    const st = tg.querySelector('.tg-state');
    if (st) st.textContent = S.annotMode ? '[ON]' : '[OFF]';
    const icon = tg.querySelector('.annot-arrow-icon') || tg.querySelector('i');
    if (icon && icon.style) {
      icon.style.color = S.annotMode ? USER_ANNOT_COLORS[colKey] : '';
    }
    const menu = els.annotColorMenu || $('annot-color-menu');
    if (menu && menu.querySelectorAll) {
      menu.querySelectorAll('.annot-color-opt').forEach(opt => {
        const c = opt.dataset && opt.dataset.color;
        opt.classList.toggle('active', c === S.annotColor);
      });
    }
  }

  function setAnnotColor(color) {
    if (!USER_ANNOT_COLORS[color]) return;
    S.annotColor = color;
    syncAnnotToggleUI();
  }

  function openAnnotColorMenu() {
    const menu = els.annotColorMenu || $('annot-color-menu');
    if (!menu) return false;
    if (!S.annotMode) {
      setAnnotMode(true);
      if (!S.annotMode) return false;
    }
    menu.classList.remove('hidden');
    if (els.toggleAnnot) els.toggleAnnot.setAttribute('aria-expanded', 'true');
    syncAnnotToggleUI();
    updateAnnotMenuHover(null, null);
    sound('open');
    return true;
  }

  function closeAnnotColorMenu() {
    const menu = els.annotColorMenu || $('annot-color-menu');
    if (menu) {
      menu.classList.add('hidden');
      if (menu.querySelectorAll) menu.querySelectorAll('.annot-color-opt').forEach(opt => opt.classList.remove('hovered'));
    }
    if (els.toggleAnnot) els.toggleAnnot.setAttribute('aria-expanded', 'false');
  }

  function updateAnnotMenuHover(x, y) {
    const menu = els.annotColorMenu || $('annot-color-menu');
    if (!menu || !menu.querySelectorAll) return null;
    const opts = Array.from(menu.querySelectorAll('.annot-color-opt'));
    let matched = null;
    if (typeof x === 'number' && typeof y === 'number') {
      for (const opt of opts) {
        const r = opt.getBoundingClientRect ? opt.getBoundingClientRect() : null;
        if (r && r.width > 0 && x >= r.left - 24 && x <= r.right + 24 && y >= r.top && y <= r.bottom) {
          matched = opt.dataset && opt.dataset.color;
          break;
        }
      }
    }
    const targetColor = USER_ANNOT_COLORS[matched] ? matched : ((annotHold && annotHold.hoveredColor) || S.annotColor);
    opts.forEach(opt => opt.classList.toggle('hovered', (opt.dataset && opt.dataset.color) === targetColor));
    if (annotHold && annotHold.hoveredColor !== targetColor) {
      annotHold.hoveredColor = targetColor;
      syncAnnotToggleUI(targetColor);
      sound('hover');
    }
    return matched;
  }

  function bindAnnotColorPicker() {
    const btn = els.toggleAnnot;
    if (!btn || !btn.addEventListener) return;
    btn.addEventListener('contextmenu', (e) => { e.preventDefault(); });
    btn.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      if (S.paused || S.review.active || ['bot', 'pvp', 'online', 'puzzle'].indexOf(S.mode) < 0) return;
      if (annotHold && annotHold.timer) clearTimeout(annotHold.timer);
      annotHold = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        menuOpen: false,
        hoveredColor: S.annotColor,
        timer: setTimeout(() => {
          if (!annotHold || annotHold.menuOpen) return;
          if (openAnnotColorMenu()) {
            annotHold.menuOpen = true;
            annotHold.hoveredColor = S.annotColor;
          }
        }, 260)
      };
    });

    const onHoldMove = (e) => {
      if (!annotHold || (annotHold.id != null && e.pointerId !== annotHold.id)) return;
      if (!annotHold.menuOpen) {
        const dy = (e.clientY || 0) - (annotHold.startY || 0);
        if (dy > 16) {
          if (annotHold.timer) { clearTimeout(annotHold.timer); annotHold.timer = null; }
          if (openAnnotColorMenu()) {
            annotHold.menuOpen = true;
            annotHold.hoveredColor = S.annotColor;
          }
        }
      }
      if (annotHold.menuOpen) {
        if (e.preventDefault) e.preventDefault();
        updateAnnotMenuHover(e.clientX, e.clientY);
      }
    };

    const onHoldEnd = (e) => {
      if (!annotHold || (annotHold.id != null && e.pointerId != null && e.pointerId !== annotHold.id)) return;
      if (annotHold.timer) { clearTimeout(annotHold.timer); annotHold.timer = null; }
      const wasOpen = annotHold.menuOpen;
      if (wasOpen) {
        if (typeof e.clientX === 'number' && typeof e.clientY === 'number') {
          updateAnnotMenuHover(e.clientX, e.clientY);
        }
        const chosen = USER_ANNOT_COLORS[annotHold.hoveredColor] ? annotHold.hoveredColor : S.annotColor;
        annotHold = null;
        closeAnnotColorMenu();
        setAnnotColor(chosen);
        sound('select');
        annotHoldSuppressUntil = Date.now() + 350;
      } else {
        annotHold = null;
      }
    };

    window.addEventListener('pointermove', onHoldMove);
    window.addEventListener('pointerup', onHoldEnd);
    window.addEventListener('pointercancel', onHoldEnd);
  }

  function setAnnotMode(on) {
    const next = !!on;
    if (next) {
      if (checkPausedBlock()) return;
      if (S.review.active || ['bot', 'pvp', 'online', 'puzzle'].indexOf(S.mode) < 0) return;
      S.annotMode = true;
      S.selected = null;
      S.legal = [];
      syncAnnotToggleUI();
      sound('confirm');
      render();
    } else {
      S.annotMode = false;
      closeAnnotColorMenu();
      syncAnnotToggleUI();
      clearUserAnnotations();
      sound('cancel');
      render();
    }
  }

  /* ------------------------------------------------------------------
     Language
     ------------------------------------------------------------------ */
  function applyLanguage() {
    I18N.apply(document);
    if (els.pauseHoldText) {
      els.pauseHoldText.textContent = T(isMobilePauseMode() ? 'pause.hold' : 'pause.click');
    }
    if (els.tcSelect) syncCustomSelect(els.tcSelect);
    if ($('online-tc-select')) syncCustomSelect($('online-tc-select'));
    syncSettingsUI();
    renderBotRoster();
    renderBotCard();
    renderBotLine();
    renderStatus();
    renderPlayers();
    if (S.coach.entry && S.coach.entry.cls) {
      renderCoach(S.review.active ? S.reviewCommentFn : null);
    } else if (S.review.active && S.reviewCommentFn) {
      S.coachFn = S.reviewCommentFn;
      renderCoachText();
    } else {
      renderCoachText();
    }
    if (S.review.summary) renderSummary();
    renderMoveList();
    renderPuzzleFilter();
    renderPuzzleList();
    renderPuzzleInfo();
    renderArchive();
    renderGameOver();
    renderPvpColorBadges();
    syncModeChrome();
    if (window.Study && Study.applyLanguage) Study.applyLanguage();
  }

  /* ------------------------------------------------------------------
     Wiring
     ------------------------------------------------------------------ */
  function bind() {
    // generic UI hover & click sounds matching CDN theme
    const SILENT_BTN = '.review-nav .tool-btn, .study-nav-btn';
    document.addEventListener('mouseover', (e) => {
      const btn = e.target.closest('.themebutton, .tool-btn, .dropContent, .seg-btn, .bot-chip');
      if (btn && btn.matches(SILENT_BTN)) { bind._lastHover = btn; return; }
      if (btn && btn !== bind._lastHover) {
        bind._lastHover = btn;
        sound('hover');
      } else if (!btn) {
        bind._lastHover = null;
      }
    });

    document.addEventListener('click', (e) => {
      YoRHaAudio.init();
      const t = e.target.closest('.themebutton, .tool-btn, .dropContent, .seg-btn');
      if (t && !t.matches(SILENT_BTN)) sound('click');
      const close = e.target.closest('[data-close]');
      if (close) closeModal(close.dataset.close);
    });

    document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', (e) => {
      if (e.target === m && m.id !== 'modal-promo') closeModal(m.id);
    }));

    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      if (S.view === 'game' && S.review.active) {
        if (e.key === 'ArrowLeft') reviewGo(S.review.index - 1);
        else if (e.key === 'ArrowRight') reviewGo(S.review.index + 1);
        else if (e.key === 'Home') reviewGo(0);
        else if (e.key === 'End') reviewGo(S.review.fens.length - 1);
        else if (e.key === 'c') nextCritical();
      }
      if (e.key === 'Escape') document.querySelectorAll('.modal:not(.hidden)').forEach(m => closeModal(m.id));
    });

    // Main Menu bindings
    const playBtn = $('menu-btn-play');
    const playSub = $('menu-play-sub');
    playBtn.onclick = () => {
      const isOpen = playSub.classList.toggle('hidden');
      playBtn.classList.toggle('open', !isOpen);
    };
    $('menu-sub-bot').onclick = () => openSetupModal('bot');
    $('menu-sub-pvp').onclick = () => openSetupModal('pvp');
    if ($('menu-sub-online')) $('menu-sub-online').onclick = () => openOnlineModal('create');
    $('menu-sub-puzzles').onclick = () => {
      renderPuzzleFilter();
      renderPuzzleList();
      openModal('modal-puzzles');
    };
    if ($('menu-btn-study')) $('menu-btn-study').onclick = () => showStudyScreen();
    $('menu-btn-load').onclick = () => {
      renderArchive();
      openModal('modal-load');
    };
    $('menu-btn-settings').onclick = () => {
      syncSettingsUI();
      openModal('modal-settings');
    };
    $('menu-btn-profile').onclick = openProfile;

    // Board input
    els.board.addEventListener('pointerdown', onPointerDown);
    els.board.addEventListener('pointermove', onPointerMove);
    els.board.addEventListener('pointerup', onPointerUp);
    els.board.addEventListener('pointercancel', onPointerCancel);
    els.board.addEventListener('mousedown', (e) => {
      if (e.button === 2 && canUseBoardAnnotations({ pointerType: 'mouse' })) e.preventDefault();
    });
    els.board.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (annotDrag && !annotDrag.isTouchMode) finalizeAnnotDrag(e.clientX, e.clientY);
    });
    els.board.addEventListener('lostpointercapture', (e) => {
      if (annotDrag && e.pointerId === annotDrag.id) finalizeAnnotDrag();
    });
    window.addEventListener('pointermove', (e) => {
      if (annotDrag && e.pointerId === annotDrag.id) onPointerMove(e);
    });
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('mouseup', (e) => {
      if (annotDrag && !annotDrag.isTouchMode && e.button === 2) finalizeAnnotDrag(e.clientX, e.clientY);
    }, true);
    window.addEventListener('contextmenu', (e) => {
      if (annotDrag && !annotDrag.isTouchMode) {
        e.preventDefault();
        finalizeAnnotDrag(e.clientX, e.clientY);
      }
    }, true);
    window.addEventListener('blur', onPointerCancel);

    // Game Screen Toolbar
    $('btn-back-menu').onclick = () => showMenuScreen(false);
    if ($('btn-mobile-menu')) $('btn-mobile-menu').onclick = openMobileDrawer;
    if ($('btn-drawer-close')) $('btn-drawer-close').onclick = closeMobileDrawer;
    if (els.mobileDrawerBackdrop) els.mobileDrawerBackdrop.onclick = closeMobileDrawer;
    // Swipe-to-close (drag drawer toward the right edge; release past half width to dismiss)
    if (els.mobileDrawer) {
      const dr = els.mobileDrawer;
      let sx = 0, sy = 0, dx = 0, tracking = false, horiz = false;
      dr.addEventListener('touchstart', (e) => {
        if (!dr.classList.contains('open') || e.touches.length !== 1) return;
        sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = 0; tracking = true; horiz = false;
      }, { passive: true });
      dr.addEventListener('touchmove', (e) => {
        if (!tracking) return;
        const mx = e.touches[0].clientX - sx, my = e.touches[0].clientY - sy;
        if (!horiz) {
          if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
          if (Math.abs(my) > Math.abs(mx)) { tracking = false; return; }
          horiz = true;
          dr.style.transition = 'none';
        }
        dx = Math.max(0, mx);
        dr.style.transform = 'translateX(' + dx + 'px)';
      }, { passive: true });
      const endSwipe = () => {
        if (!tracking) return;
        tracking = false;
        dr.style.transition = '';
        const w = dr.getBoundingClientRect().width;
        const shouldClose = horiz && dx > w / 2;
        dr.style.transform = '';
        if (shouldClose) { closeMobileDrawer(); sound('cancel'); }
      };
      dr.addEventListener('touchend', endSwipe);
      dr.addEventListener('touchcancel', endSwipe);
    }
    if ($('drawer-btn-menu')) $('drawer-btn-menu').onclick = () => { closeMobileDrawer(); showMenuScreen(false); };
    if ($('drawer-btn-load')) $('drawer-btn-load').onclick = () => { closeMobileDrawer(); renderArchive(); openModal('modal-load'); };
    if ($('drawer-btn-profile')) $('drawer-btn-profile').onclick = () => { closeMobileDrawer(); openProfile(); };
    if ($('drawer-btn-settings')) $('drawer-btn-settings').onclick = () => { closeMobileDrawer(); syncSettingsUI(); openModal('modal-settings'); };

    if (els.pauseCover) {
      els.pauseCover.addEventListener('pointerdown', startPauseHold);
      els.pauseCover.addEventListener('pointerup', cancelPauseHold);
      els.pauseCover.addEventListener('pointercancel', cancelPauseHold);
      els.pauseCover.addEventListener('pointerleave', cancelPauseHold);
      els.pauseCover.addEventListener('contextmenu', e => e.preventDefault());
    }
    els.btnLang.onclick = () => { I18N.setLang(I18N.lang === 'vi' ? 'en' : 'vi'); };
    if (els.btnBgm) {
      els.btnBgm.onclick = () => {
        const s = YStorage.saveSettings({ bgm: !YStorage.getSettings().bgm });
        YoRHaAudio.setBgmEnabled(s.bgm);
        if (s.bgm && S.view === 'game') YoRHaAudio.startBgm();
        syncSettingsUI();
      };
    }
    els.btnAudio.onclick = () => {
      const s = YStorage.saveSettings({ audio: !YStorage.getSettings().audio });
      YoRHaAudio.setEnabled(s.audio);
      syncSettingsUI();
      sound('confirm');
    };
    $('btn-open-load').onclick = () => {
      renderArchive();
      openModal('modal-load');
    };
    $('btn-profile').onclick = openProfile;
    $('btn-settings').onclick = () => { syncSettingsUI(); openModal('modal-settings'); };

    // Setup Modal
    document.querySelectorAll('#mode-select .seg-btn').forEach(b => b.onclick = () => {
      S.setup.mode = b.dataset.mode;
      document.querySelectorAll('#mode-select .seg-btn').forEach(x => x.classList.toggle('active', x === b));
      $('bot-setup').classList.toggle('hidden', S.setup.mode !== 'bot');
      $('pvp-setup').classList.toggle('hidden', S.setup.mode !== 'pvp');
    });
    document.querySelectorAll('#color-select .seg-btn').forEach(b => b.onclick = () => {
      S.setup.color = b.dataset.color;
      document.querySelectorAll('#color-select .seg-btn').forEach(x => x.classList.toggle('active', x === b));
    });
    if ($('btn-pvp-switch')) {
      $('btn-pvp-switch').onclick = () => {
        S.setup.pvpTopColor = S.setup.pvpTopColor === 'w' ? 'b' : 'w';
        renderPvpColorBadges();
        sound('select');
      };
    }
    $('btn-start').onclick = () => {
      newGame({ mode: S.setup.mode, force: true });
    };
    $('opt-autoflip').onchange = (e) => { YStorage.saveSettings({ autoFlip: e.target.checked }); syncSettingsUI(); };

    // Online Lobby Modal
    document.querySelectorAll('#online-tab-select .seg-btn').forEach(b => b.onclick = () => switchOnlineTab(b.dataset.tab));
    document.querySelectorAll('#online-color-select .seg-btn').forEach(b => b.onclick = () => {
      S.setup.onlineColor = b.dataset.color || 'w';
      document.querySelectorAll('#online-color-select .seg-btn').forEach(x => x.classList.toggle('active', x === b));
    });
    const highlightInviteEnd = (inputEl, text) => {
      if (!inputEl) return;
      if (text && inputEl.value !== text) inputEl.value = text;
      const len = String(inputEl.value || '').length;
      const applySel = () => {
        try {
          if (typeof inputEl.focus === 'function') {
            try { inputEl.focus({ preventScroll: true }); } catch (e) { inputEl.focus(); }
          }
          if (typeof inputEl.setSelectionRange === 'function') {
            inputEl.setSelectionRange(0, len, 'forward');
          } else if (typeof inputEl.select === 'function') {
            inputEl.select();
          }
          if (typeof inputEl.scrollWidth === 'number') {
            inputEl.scrollLeft = inputEl.scrollWidth;
          }
        } catch (x) { /* ignore */ }
      };
      applySel();
      setTimeout(applySel, 0);
    };
    const fallbackCopyText = (text, inputEl) => {
      let ok = false;
      try {
        if (inputEl && document.execCommand) {
          highlightInviteEnd(inputEl, text);
          ok = !!document.execCommand('copy');
        }
      } catch (e) { ok = false; }
      if (!ok && document.createElement && document.body && document.body.appendChild) {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.top = '-9999px';
          ta.style.left = '-9999px';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          if (typeof ta.focus === 'function') ta.focus();
          if (typeof ta.select === 'function') ta.select();
          if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(0, text.length);
          ok = !!(document.execCommand && document.execCommand('copy'));
          ta.remove();
        } catch (e) { ok = false; }
      }
      return ok;
    };
    const copyOnlineUrl = () => {
      const inp = $('online-invite-url');
      const url = (window.OnlineClient && OnlineClient.getSession().inviteUrl) || S.online.inviteUrl || (inp && inp.value) || '';
      if (!url) return;
      const modalOpen = $('modal-online') && !$('modal-online').classList.contains('hidden');
      const finishCopy = (copied) => {
        if (modalOpen && inp) highlightInviteEnd(inp, url);
        if (copied) {
          toast(T('online.linkCopied'));
          sound('confirm');
        } else {
          sound('error');
        }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        if (modalOpen && inp) highlightInviteEnd(inp, url);
        navigator.clipboard.writeText(url)
          .then(() => finishCopy(true))
          .catch(() => finishCopy(fallbackCopyText(url, modalOpen ? inp : null)));
      } else {
        finishCopy(fallbackCopyText(url, modalOpen ? inp : null));
      }
    };
    if ($('btn-online-copy')) $('btn-online-copy').onclick = copyOnlineUrl;
    if ($('btn-online-banner-copy')) $('btn-online-banner-copy').onclick = copyOnlineUrl;
    if ($('btn-online-cancel')) {
      $('btn-online-cancel').onclick = () => {
        if (window.OnlineClient) OnlineClient.leaveRoom(false);
        if ($('online-waiting-box')) $('online-waiting-box').classList.add('hidden');
        if ($('online-room-code')) $('online-room-code').textContent = '------';
        if ($('online-invite-url')) $('online-invite-url').value = '';
        if ($('btn-online-copy')) $('btn-online-copy').disabled = true;
        setOnlineLobbyStatus('online-wait-status', '', false);
        sound('cancel');
      };
    }
    if ($('btn-online-create')) {
      $('btn-online-create').onclick = async () => {
        const p = readOnlinePlayerInputs();
        if (!p || !window.OnlineClient) return;
        const tc = $('online-tc-select') ? $('online-tc-select').value : 'none';
        const btn = $('btn-online-create');
        const copyBtn = $('btn-online-copy');
        btn.disabled = true;
        if (copyBtn) copyBtn.disabled = true;
        if ($('online-room-code')) $('online-room-code').textContent = '------';
        if ($('online-invite-url')) $('online-invite-url').value = '';
        setOnlineLobbyStatus('online-wait-status', T('online.connecting'), false);
        if ($('online-waiting-box')) $('online-waiting-box').classList.remove('hidden');
        try {
          const sess = await OnlineClient.createRoom({
            name: p.name,
            elo: p.elo,
            color: S.setup.onlineColor || 'w',
            timeControl: tc
          });
          if ($('online-room-code')) $('online-room-code').textContent = sess.roomId;
          if ($('online-invite-url')) {
            $('online-invite-url').value = sess.inviteUrl;
            $('online-invite-url').scrollLeft = $('online-invite-url').scrollWidth;
          }
          if (copyBtn) copyBtn.disabled = false;
          setOnlineLobbyStatus('online-wait-status', T('online.waiting'), false);
        } catch (err) {
          if ($('online-waiting-box')) $('online-waiting-box').classList.add('hidden');
          toast(T('online.errConnect'), true);
          sound('error');
        } finally {
          btn.disabled = false;
        }
      };
    }
    if ($('btn-online-join')) {
      $('btn-online-join').onclick = async () => {
        const p = readOnlinePlayerInputs();
        if (!p || !window.OnlineClient) return;
        const raw = $('online-join-input') ? $('online-join-input').value : '';
        const roomId = OnlineClient.extractRoomId(raw);
        if (!roomId) {
          setOnlineLobbyStatus('online-join-status', T('online.errInvalidCode'), true);
          sound('error');
          return;
        }
        const btn = $('btn-online-join');
        btn.disabled = true;
        setOnlineLobbyStatus('online-join-status', T('online.connecting'), false);
        try {
          await OnlineClient.joinRoom({ roomInput: roomId, name: p.name, elo: p.elo });
        } catch (err) {
          const code = err && err.message ? err.message : '';
          const msgKey = code === 'room_not_found' ? 'online.errRoomNotFound'
            : (code === 'room_full' ? 'online.errRoomFull'
              : (code === 'invalid_room' ? 'online.errInvalidCode' : 'online.errConnect'));
          setOnlineLobbyStatus('online-join-status', T(msgKey), true);
          sound('error');
        } finally {
          btn.disabled = false;
        }
      };
    }
    if ($('btn-rematch-accept')) {
      $('btn-rematch-accept').onclick = () => {
        closeModal('modal-rematch');
        if (window.OnlineClient) OnlineClient.acceptRematch();
        sound('confirm');
      };
    }
    if ($('btn-rematch-decline')) {
      $('btn-rematch-decline').onclick = () => {
        closeModal('modal-rematch');
        if (window.OnlineClient) OnlineClient.declineRematch();
        sound('cancel');
      };
    }

    // Board controls
    $('btn-new').onclick = handleNewGameClick;
    $('btn-flip').onclick = flip;
    $('btn-takeback').onclick = takeback;
    $('btn-resign').onclick = resign;
    els.toggleLive.onclick = () => setLiveEval(!S.liveEval);
    if (els.toggleAnnot) {
      els.toggleAnnot.onclick = () => {
        if (Date.now() < annotHoldSuppressUntil) return;
        setAnnotMode(!S.annotMode);
      };
    }
    bindAnnotColorPicker();

    // Coach
    els.btnOptimal.onclick = showOptimal;
    els.btnCoachTakeback.onclick = takeback;

    // Review
    $('rv-prev').onclick = () => reviewGo(S.review.index - 1);
    $('rv-next').onclick = () => reviewGo(S.review.index + 1);
    $('rv-critical').onclick = nextCritical;
    els.evalGraph.addEventListener('click', (e) => {
      if (!S.review.active) return;
      const r = els.evalGraph.getBoundingClientRect();
      const n = S.review.fens.length - 1;
      reviewGo(Math.round((e.clientX - r.left) / r.width * n));
    });
    $('btn-analyze').onclick = () => startReview();
    $('btn-save').onclick = saveCurrent;
    $('btn-export').onclick = exportCurrent;
    if ($('btn-review-study')) $('btn-review-study').onclick = openCurrentMatchInStudy;
    $('btn-import').onclick = () => $('file-import').click();
    $('file-import').onchange = (e) => { const f = e.target.files[0]; if (f) importFile(f); e.target.value = ''; };

    // Game Over Modal
    $('btn-go-review').onclick = () => { closeModal('modal-gameover'); startReview(); };
    $('btn-go-new').onclick = () => { closeModal('modal-gameover'); handleNewGameClick(); };

    // Puzzles
    els.puzzleFilter.onchange = (e) => { S.puzzleFilter = e.target.value; renderPuzzleList(); };
    $('btn-puzzle-retry').onclick = puzzleRetry;
    $('btn-puzzle-next').onclick = puzzleNext;
    if ($('btn-puzzle-choose')) {
      $('btn-puzzle-choose').onclick = () => {
        renderPuzzleFilter();
        renderPuzzleList();
        openModal('modal-puzzles');
      };
    }

    // Settings Modal
    document.querySelectorAll('#set-lang .seg-btn').forEach(b => b.onclick = () => I18N.setLang(b.dataset.lang));
    if ($('set-bgm')) {
      $('set-bgm').onchange = (e) => {
        YStorage.saveSettings({ bgm: e.target.checked });
        YoRHaAudio.setBgmEnabled(e.target.checked);
        if (e.target.checked && S.view === 'game') YoRHaAudio.startBgm();
        syncSettingsUI();
      };
    }
    if ($('set-bgm-volume')) {
      $('set-bgm-volume').oninput = (e) => {
        const v = e.target.value / 100;
        YStorage.saveSettings({ bgmVolume: v });
        YoRHaAudio.setBgmVolume(v);
      };
    }
    $('set-audio').onchange = (e) => { YStorage.saveSettings({ audio: e.target.checked }); YoRHaAudio.setEnabled(e.target.checked); syncSettingsUI(); };
    $('set-volume').oninput = (e) => { const v = e.target.value / 100; YStorage.saveSettings({ volume: v }); YoRHaAudio.setVolume(v); };
    $('set-volume').onchange = () => sound('confirm');
    $('set-live').onchange = (e) => setLiveEval(e.target.checked);
    $('set-legal').onchange = (e) => { YStorage.saveSettings({ showLegal: e.target.checked }); render(); };
    $('set-coords').onchange = (e) => { YStorage.saveSettings({ showCoords: e.target.checked }); syncSettingsUI(); };
    $('set-autoflip').onchange = (e) => { YStorage.saveSettings({ autoFlip: e.target.checked }); syncSettingsUI(); };
    $('set-cloud').onchange = (e) => { YStorage.saveSettings({ cloudEval: e.target.checked }); Engine.cloudEnabled = e.target.checked; };

    // Profile Modal
    $('btn-profile-save').onclick = saveProfile;

    I18N.onChange(() => applyLanguage());
    window.addEventListener('resize', () => {
      if (drag) onPointerCancel();
      syncBoardControlsPlacement();
      if (S.paused && els.pauseHoldText) {
        els.pauseHoldText.textContent = T(isMobilePauseMode() ? 'pause.hold' : 'pause.click');
      }
    });
  }

  /* ------------------------------------------------------------------
     Init
     ------------------------------------------------------------------ */
  function init() {
    els.screenMenu = $('screen-menu');
    els.screenGame = $('screen-game');
    els.screenStudy = $('screen-study');
    els.mobileBrand = $('mobile-toolbar-brand');
    els.desktopBrand = $('desktop-toolbar-brand');
    els.sideBoxTitle = $('side-box-title');
    els.puzzleTopControls = $('puzzle-top-controls');
    els.board = $('board');
    els.colCenter = $('col-center');
    els.colRight = $('col-right');
    els.boardControls = $('board-controls');
    els.sideBox = document.querySelector('#col-right .side-box');
    els.sideBoxBody = document.querySelector('#col-right .side-box-body');
    els.pauseCover = $('board-pause-cover');
    els.pauseHoldFill = $('pause-hold-fill');
    els.pauseHoldText = els.pauseCover ? els.pauseCover.querySelector('.pause-hold-text') : null;
    els.mobileDrawer = $('mobile-drawer');
    els.mobileDrawerBackdrop = $('mobile-drawer-backdrop');
    els.arrowGroup = $('arrow-group');
    els.userAnnotHighlights = $('user-annot-highlights');
    els.userAnnotArrows = $('user-annot-arrows');
    els.evalBar = $('eval-bar'); els.evalFill = $('eval-fill'); els.evalText = $('eval-text');
    els.barTop = $('bar-top'); els.barBottom = $('bar-bottom');
    els.status = $('status-line');
    els.toast = $('toast');
    els.paneCoach = $('pane-coach');
    els.paneBot = $('pane-bot');
    els.paneOnline = $('pane-online');
    els.onlineStatusDot = $('online-status-dot');
    els.onlineRoomLabel = $('online-room-label');
    els.panePuzzleActive = $('pane-puzzle-active');
    els.reviewControlsWrap = $('review-controls-wrap');
    els.coachBadge = $('coach-badge'); els.coachEval = $('coach-eval'); els.coachSource = $('coach-source');
    els.coachText = $('coach-text'); els.coachBest = $('coach-best');
    els.btnOptimal = $('btn-optimal'); els.btnCoachTakeback = $('btn-coach-takeback');
    els.moveList = $('move-list'); els.reviewSummary = $('review-summary'); els.evalGraph = $('eval-graph');
    els.reviewComment = $('review-comment'); els.reviewProgress = $('review-progress');
    els.puzzleFilter = $('puzzle-filter'); els.puzzleList = $('puzzle-list'); els.puzzleInfo = $('puzzle-info');
    els.puzzleProgress = $('puzzle-progress');
    els.archiveList = $('archive-list');
    els.botRoster = $('bot-roster'); els.botSelectedDesc = $('bot-selected-desc');
    els.botPortrait = $('bot-portrait'); els.botName = $('bot-name');
    els.botElo = $('bot-elo'); els.botDialogue = $('bot-dialogue');
    els.btnLang = $('btn-lang'); els.btnBgm = $('btn-bgm'); els.btnAudio = $('btn-audio'); els.toggleLive = $('toggle-live');
    els.toggleAnnot = $('toggle-annot');
    els.annotColorMenu = $('annot-color-menu');
    els.tcSelect = $('tc-select');

    const settings = YStorage.getSettings();
    S.liveEval = false;
    YStorage.saveSettings({ liveEval: false });
    S.setup.botId = Bots.get(settings.lastBot) ? settings.lastBot : 'cadet';
    S.setup.color = settings.lastColor || 'w';
    document.querySelectorAll('#color-select .seg-btn').forEach(x => x.classList.toggle('active', x.dataset.color === S.setup.color));
    els.tcSelect.value = settings.timeControl || 'none';
    Engine.cloudEnabled = settings.cloudEval;
    YoRHaAudio.setEnabled(settings.audio);
    YoRHaAudio.setVolume(settings.volume);
    YoRHaAudio.setBgmEnabled(settings.bgm !== false);
    YoRHaAudio.setBgmVolume(settings.bgmVolume != null ? settings.bgmVolume : 0.35);

    const profile = YStorage.getProfile();
    S.white = { name: profile.p1.name, elo: profile.p1.elo, isBot: false, botId: null };
    S.black = { name: profile.p2.name, elo: profile.p2.elo, isBot: false, botId: null };

    initOnlineClientHandlers();
    bind();
    buildBoard();
    applyLanguage();
    render();
    syncAnalysisVisibility();

    try {
      const sp = new URLSearchParams(window.location.search || '');
      const joinCode = sp.get('join') || sp.get('room');
      if (joinCode && window.OnlineClient && OnlineClient.extractRoomId(joinCode)) {
        openOnlineModal('join', window.location.href || joinCode);
      }
    } catch (x) { /* ignore */ }

    setStatus(() => T('status.engineLoading'));
    Engine.init().then(kind => {
      renderEngineInfo();
      if (S.mode === 'idle') setStatus(() => T('status.engineReady', { engine: kind.toUpperCase() }) + ' ' + T('status.idle'));
      if (kind === 'mini') toast(T('alert.engineFail'), true);
    });
  }

  window.App = {
    state: S,
    init,
    showMenuScreen, showGameScreen, showStudyScreen, openCurrentMatchInStudy,
    newGame, loadPuzzle, startReview, applyLanguage, render, syncSettingsUI,
    syncBoardControlsPlacement,
    setLiveEval, setAnnotMode, setAnnotColor, canInteract, askMatchName, autoSaveCurrentMatch, renderArchive,
    openOnlineModal, startOnlineGameFromRoomState, handleNewGameClick,
    drawArrows, clearArrows, clearUserAnnotations, userAnnotColor, canUseBoardAnnotations, buildAnnotArrowPath,
    takeback, resign, flip, showOptimal,
    reviewGo, nextCritical, buildMatchRecord, onPlayerMove: playerMove,
    pieceSVG, toast, askConfirm, askPromotion, openModal, closeModal,
    _annotHandlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, finalizeAnnotDrag, renderUserAnnotations }
  };

  document.addEventListener('DOMContentLoaded', init);
})();
