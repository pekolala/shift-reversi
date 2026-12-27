import {
  BOARD_SIZE,
  createInitialBoard,
  cloneBoard,
  getValidMoves,
  applyMove,
  countDiscs,
  getWinner,
  opponentOf,
} from './reversiLogic.js';
import {
  SHIFT_META,
  GAME_MODES,
  triggerKey,
  createInitialTriggers,
  generateUpcomingEvent,
  applyShift,
  resolveCascadeFlips,
  getPreviewAffectedCells,
  describeShiftEvent,
} from './shiftEngine.js';
import { chooseBestMove } from './ai.js';
import { soundEngine } from './audio.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const state = {
  modeId: 'hybrid',
  opponent: 'cpu-normal', // 'cpu-normal' | 'cpu-easy' | 'pvp'
  cascadeEnabled: true,
  hintsEnabled: true,
  board: createInitialBoard(),
  triggers: createInitialTriggers('hybrid'),
  currentPlayer: 'black',
  turnNumber: 0,
  upcomingEvent: null,
  lastMove: null,
  hoverCell: null,
  busy: false,
  gameOver: false,
  history: [], // undo snapshots
  logs: [],
  toastTimer: null,
};

// DOM references
const elBoard = document.getElementById('board');
const elBoardWrapper = document.getElementById('board-wrapper');
const elAnimLayer = document.getElementById('anim-layer');
const elScoreBlack = document.getElementById('score-black');
const elScoreWhite = document.getElementById('score-white');
const elCardBlack = document.getElementById('player-card-black');
const elCardWhite = document.getElementById('player-card-white');
const elRoleWhite = document.getElementById('role-white');
const elTurnIndicator = document.getElementById('turn-indicator');
const elTurnCounter = document.getElementById('turn-counter');
const elUpcomingBanner = document.getElementById('upcoming-banner');
const elUpcomingIcon = document.getElementById('upcoming-icon');
const elUpcomingText = document.getElementById('upcoming-text');
const elUpcomingCountdown = document.getElementById('upcoming-countdown');
const elHoverHint = document.getElementById('hover-hint');
const elToast = document.getElementById('toast');
const elGameOver = document.getElementById('gameover-overlay');
const elGameOverTitle = document.getElementById('gameover-title');
const elFinalBlack = document.getElementById('final-black');
const elFinalWhite = document.getElementById('final-white');
const elModeList = document.getElementById('mode-list');
const elSelectOpponent = document.getElementById('select-opponent');
const elToggleCascade = document.getElementById('toggle-cascade');
const elToggleHints = document.getElementById('toggle-hints');
const elHistoryLog = document.getElementById('history-log');
const elBtnSound = document.getElementById('btn-sound');
const elBtnUndo = document.getElementById('btn-undo');
const elBtnReset = document.getElementById('btn-reset');
const elBtnPlayAgain = document.getElementById('btn-play-again');
const elBtnRules = document.getElementById('btn-rules');
const elBtnCloseRules = document.getElementById('btn-close-rules');
const elBtnRulesOk = document.getElementById('btn-rules-ok');
const elRulesModal = document.getElementById('rules-modal');

function isCpuTurn() {
  return state.opponent !== 'pvp' && state.currentPlayer === 'white' && !state.gameOver;
}

function playerName(player) {
  return player === 'black' ? '黒' : '白';
}

function addLog(text, type = 'normal') {
  state.logs.unshift({ text, type });
  if (state.logs.length > 24) state.logs.pop();
  renderLogs();
}

function showToast(text, kind = 'shift', duration = 1250) {
  if (state.toastTimer) clearTimeout(state.toastTimer);
  elToast.textContent = text;
  elToast.className = `toast ${kind}`;
  elToast.hidden = false;
  state.toastTimer = setTimeout(() => {
    elToast.hidden = true;
  }, duration);
}

function saveSnapshot() {
  state.history.push({
    board: cloneBoard(state.board),
    triggers: JSON.parse(JSON.stringify(state.triggers)),
    currentPlayer: state.currentPlayer,
    turnNumber: state.turnNumber,
    upcomingEvent: state.upcomingEvent ? { ...state.upcomingEvent } : null,
    lastMove: state.lastMove ? [...state.lastMove] : null,
    gameOver: state.gameOver,
    logs: state.logs.map((l) => ({ ...l })),
  });
  if (state.history.length > 40) state.history.shift();
}

function startNewGame(modeId = state.modeId) {
  state.modeId = modeId;
  state.board = createInitialBoard();
  state.triggers = createInitialTriggers(modeId);
  state.currentPlayer = 'black';
  state.turnNumber = 0;
  state.upcomingEvent = generateUpcomingEvent(modeId, 0);
  state.lastMove = null;
  state.hoverCell = null;
  state.busy = false;
  state.gameOver = false;
  state.history = [];
  state.logs = [{ text: `「${GAME_MODES[modeId].name}」モードで対局開始！`, type: 'normal' }];

  elGameOver.hidden = true;
  elToast.hidden = true;
  elBoardWrapper.className = 'board-wrapper';
  elAnimLayer.innerHTML = '';

  renderModeList();
  renderLogs();
  renderAll();
}

function undoMove() {
  if (state.busy || state.history.length === 0) return;

  // CPU戦なら黒の手番まで戻る（可能なら2手分）
  let target = state.history.pop();
  if (state.opponent !== 'pvp' && target.currentPlayer === 'white' && state.history.length > 0) {
    target = state.history.pop();
  }

  state.board = target.board;
  state.triggers = target.triggers;
  state.currentPlayer = target.currentPlayer;
  state.turnNumber = target.turnNumber;
  state.upcomingEvent = target.upcomingEvent;
  state.lastMove = target.lastMove;
  state.gameOver = target.gameOver;
  state.logs = target.logs;
  state.hoverCell = null;
  elGameOver.hidden = true;

  renderLogs();
  renderAll();
}

function renderModeList() {
  elModeList.innerHTML = '';
  Object.values(GAME_MODES).forEach((mode) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `mode-btn ${mode.id === state.modeId ? 'active' : ''}`;
    btn.innerHTML = `<strong>${mode.name}</strong><span>${mode.description}</span>`;
    btn.addEventListener('click', () => startNewGame(mode.id));
    elModeList.appendChild(btn);
  });
}

function renderLogs() {
  elHistoryLog.innerHTML = '';
  if (state.logs.length === 0) {
    const li = document.createElement('li');
    li.className = 'log-empty';
    li.textContent = 'まだログはありません。';
    elHistoryLog.appendChild(li);
    return;
  }
  state.logs.forEach((entry) => {
    const li = document.createElement('li');
    li.className = entry.type;
    li.textContent = entry.text;
    elHistoryLog.appendChild(li);
  });
}

function renderUpcoming() {
  if (!state.upcomingEvent) {
    elUpcomingBanner.hidden = true;
    return;
  }
  const left = Math.max(0, state.upcomingEvent.scheduledTurn - state.turnNumber);
  const meta = SHIFT_META[state.upcomingEvent.kind];
  elUpcomingBanner.hidden = false;
  elUpcomingBanner.classList.toggle('imminent', left <= 1);
  elUpcomingIcon.textContent = meta ? meta.icon : '↻';
  elUpcomingText.textContent = describeShiftEvent(state.upcomingEvent).replace('！', '');
  elUpcomingCountdown.textContent = left <= 1 ? '次の手で発動!' : `あと ${left} 手`;
}

function renderAll(animMap = null) {
  const counts = countDiscs(state.board);
  elScoreBlack.textContent = String(counts.black);
  elScoreWhite.textContent = String(counts.white);
  elCardBlack.classList.toggle('active', !state.gameOver && state.currentPlayer === 'black');
  elCardWhite.classList.toggle('active', !state.gameOver && state.currentPlayer === 'white');
  elRoleWhite.textContent = state.opponent === 'pvp' ? 'プレイヤー2' : (state.opponent === 'cpu-easy' ? 'CPU (易)' : 'CPU (標)');
  elTurnIndicator.textContent = state.gameOver
    ? '対局終了'
    : (isCpuTurn() ? 'CPU 思考中…' : `${playerName(state.currentPlayer)}の番`);
  elTurnCounter.textContent = `TURN ${state.turnNumber + 1}`;
  elBtnUndo.disabled = state.busy || state.history.length === 0;

  renderUpcoming();
  renderBoard(animMap);
}

const cellNodes = [];

function ensureBoardCells() {
  if (cellNodes.length === BOARD_SIZE * BOARD_SIZE) return;
  elBoard.innerHTML = '';
  cellNodes.length = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = (r + c) % 2 === 1 ? 'cell alt' : 'cell';
      cell.dataset.row = String(r);
      cell.dataset.col = String(c);

      cell.addEventListener('click', () => handleCellClick(r, c));
      cell.addEventListener('mouseenter', () => {
        if (!state.busy && !isCpuTurn()) {
          state.hoverCell = [r, c];
          updatePreview();
        }
      });
      cell.addEventListener('mouseleave', () => {
        if (state.hoverCell && state.hoverCell[0] === r && state.hoverCell[1] === c) {
          state.hoverCell = null;
          updatePreview();
        }
      });

      elBoard.appendChild(cell);
      cellNodes.push(cell);
    }
  }
}

function getValidMoveMap() {
  const validMoves = (!state.gameOver && !isCpuTurn() && !state.busy)
    ? getValidMoves(state.board, state.currentPlayer)
    : [];
  const validMap = new Map();
  validMoves.forEach((m) => validMap.set(triggerKey(m.row, m.col), m));
  return validMap;
}

function updatePreview(validMap = getValidMoveMap()) {
  let previewFlips = new Set();
  let previewShiftCells = new Set();
  let previewShiftColor = 'cyan';
  let hintText = isCpuTurn()
    ? 'CPUが次の手を考えています…'
    : (state.gameOver ? '対局終了です。「もう一度対局する」から再戦できます。' : '光っているマスをタップ／クリックして石を置けます。');

  if (state.hintsEnabled && state.hoverCell && !state.busy && !state.gameOver && !isCpuTurn()) {
    const hKey = triggerKey(state.hoverCell[0], state.hoverCell[1]);
    const hMove = validMap.get(hKey);
    if (hMove) {
      hMove.flips.forEach(([fr, fc]) => previewFlips.add(triggerKey(fr, fc)));
      const trig = state.triggers[hKey];
      if (trig) {
        const meta = SHIFT_META[trig.kind];
        previewShiftColor = meta ? meta.color : 'cyan';
        previewShiftCells = getPreviewAffectedCells({
          kind: trig.kind,
          row: trig.row,
          col: trig.col,
        });
        hintText = `ここに置くと ${hMove.flips.length}枚反転 → ${describeShiftEvent(trig)}`;
      } else if (state.upcomingEvent && state.turnNumber + 1 === state.upcomingEvent.scheduledTurn) {
        const meta = SHIFT_META[state.upcomingEvent.kind];
        previewShiftColor = meta ? meta.color : 'rose';
        previewShiftCells = getPreviewAffectedCells(state.upcomingEvent);
        hintText = `この手で予告イベント発動！ ${describeShiftEvent(state.upcomingEvent)}`;
      } else {
        hintText = `ここに置くと ${hMove.flips.length}枚裏返ります。`;
      }
    }
  }
  elHoverHint.textContent = hintText;

  for (let i = 0; i < cellNodes.length; i++) {
    const r = Math.floor(i / BOARD_SIZE);
    const c = i % BOARD_SIZE;
    const key = triggerKey(r, c);
    const cell = cellNodes[i];
    cell.classList.toggle('preview-flip', previewFlips.has(key));
    cell.classList.remove('preview-shift', 'cyan', 'amber', 'emerald', 'rose');
    if (previewShiftCells.has(key)) {
      cell.classList.add('preview-shift', previewShiftColor);
    }
  }
}

function renderBoard(animMap = null) {
  ensureBoardCells();
  const validMap = getValidMoveMap();

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const idx = r * BOARD_SIZE + c;
      const key = triggerKey(r, c);
      const cell = cellNodes[idx];
      const discColor = state.board[r][c];
      const trig = state.triggers[key];
      const isValid = validMap.has(key);

      // Update classes while keeping the same button element alive
      cell.className = 'cell';
      if ((r + c) % 2 === 1) cell.classList.add('alt');
      if (discColor) cell.classList.add('has-disc');
      if (isValid && state.hintsEnabled) cell.classList.add('valid');
      if (state.lastMove && state.lastMove[0] === r && state.lastMove[1] === c) {
        cell.classList.add('last-move');
      }
      if (animMap && animMap.flashCells && animMap.flashCells.has(key)) {
        cell.classList.add('shift-flash');
      }

      cell.innerHTML = '';

      if (trig) {
        const meta = SHIFT_META[trig.kind];
        const color = meta ? meta.color : 'cyan';
        cell.classList.add(`trigger-${color}`);
        const mark = document.createElement('span');
        mark.className = `trigger-mark ${color}`;
        mark.textContent = meta ? meta.short : '↻';
        mark.setAttribute('aria-hidden', 'true');
        cell.appendChild(mark);
      }

      if (discColor) {
        const disc = document.createElement('div');
        disc.className = `disc ${discColor}`;
        if (animMap && animMap.placed === key) disc.classList.add('anim-place');
        if (animMap && animMap.flips && animMap.flips.has(key)) disc.classList.add('anim-flip');
        if (animMap && animMap.cascades && animMap.cascades.has(key)) disc.classList.add('anim-cascade');
        cell.appendChild(disc);
      }

      cell.setAttribute('aria-label', `${r + 1}行${c + 1}列 ${discColor ? (discColor === 'black' ? '黒' : '白') : '空き'}`);
    }
  }

  updatePreview(validMap);
}

/**
 * 移動する石のスライドアニメーションをオーバーレイ上で実行
 */
async function animateShift(beforeBoard, shiftResult, event) {
  const { moves, affectedCells } = shiftResult;

  // 盤面全体の傾斜／回転フィードバック
  let wrapperClass = 'board-wrapper';
  if (event.kind === 'tilt_left') wrapperClass += ' tilt-left';
  else if (event.kind === 'tilt_right') wrapperClass += ' tilt-right';
  else if (event.kind === 'tilt_up') wrapperClass += ' tilt-up';
  else if (event.kind === 'tilt_down') wrapperClass += ' tilt-down';
  else if (event.kind === 'rotate_cw_all') wrapperClass += ' spin-cw';
  else if (event.kind === 'rotate_ccw_all') wrapperClass += ' spin-ccw';
  elBoardWrapper.className = wrapperClass;

  // オーバーレイに全石を配置し、移動元→移動先へ補間
  const layerRect = elAnimLayer.getBoundingClientRect();
  const cellW = layerRect.width / BOARD_SIZE;
  const cellH = layerRect.height / BOARD_SIZE;

  const moveLookup = new Map();
  moves.forEach((m) => moveLookup.set(triggerKey(m.from[0], m.from[1]), m));

  elAnimLayer.innerHTML = '';
  const nodes = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const color = beforeBoard[r][c];
      if (!color) continue;
      const node = document.createElement('div');
      node.className = 'moving-disc';
      node.style.width = `${cellW}px`;
      node.style.height = `${cellH}px`;
      node.style.transform = `translate(${c * cellW}px, ${r * cellH}px)`;
      const d = document.createElement('div');
      d.className = `disc ${color}`;
      node.appendChild(d);
      elAnimLayer.appendChild(node);

      const m = moveLookup.get(triggerKey(r, c));
      if (m) {
        nodes.push({ node, to: m.to, cellW, cellH, wrapped: m.wrapped });
      }
    }
  }

  elBoard.classList.add('hide-discs');
  // 1フレーム待ってから目標座標へ遷移
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  nodes.forEach(({ node, to, cellW: cw, cellH: ch, wrapped }) => {
    if (wrapped) {
      node.style.opacity = '0.3';
    }
    node.style.transform = `translate(${to[1] * cw}px, ${to[0] * ch}px)`;
  });

  await sleep(390);
  elAnimLayer.innerHTML = '';
  elBoard.classList.remove('hide-discs');
  elBoardWrapper.className = 'board-wrapper';

  return affectedCells;
}

async function handleCellClick(row, col) {
  if (state.busy || state.gameOver || isCpuTurn()) return;
  const moves = getValidMoves(state.board, state.currentPlayer);
  if (!moves.some((m) => m.row === row && m.col === col)) return;
  await executeTurn(row, col);
}

async function executeTurn(row, col) {
  state.busy = true;
  state.hoverCell = null;
  saveSnapshot();

  const mover = state.currentPlayer;
  const applied = applyMove(state.board, row, col, mover);
  if (!applied) {
    state.busy = false;
    return;
  }

  // 1. 着手 & 反転
  state.board = applied.board;
  state.lastMove = [row, col];
  state.turnNumber += 1;
  soundEngine.playPlace();
  setTimeout(() => soundEngine.playFlip(applied.flips.length), 60);

  const flipSet = new Set(applied.flips.map(([fr, fc]) => triggerKey(fr, fc)));
  addLog(`${playerName(mover)}：(${row + 1},${col + 1}) に着手（${applied.flips.length}枚反転）`, 'normal');
  renderAll({ placed: triggerKey(row, col), flips: flipSet });
  await sleep(340);

  // 2. 発動すべきシフトイベントを収集
  const mode = GAME_MODES[state.modeId];
  const eventsToRun = [];

  const trig = state.triggers[triggerKey(row, col)];
  if (trig) {
    eventsToRun.push({
      source: 'trigger_cell',
      kind: trig.kind,
      row: trig.row,
      col: trig.col,
    });
  }

  if (mode.comboTiltMin > 0 && applied.flips.length >= mode.comboTiltMin) {
    const dirs = ['tilt_left', 'tilt_right', 'tilt_up', 'tilt_down'];
    const kind = dirs[Math.floor(Math.random() * dirs.length)];
    eventsToRun.push({ source: 'combo', kind });
  }

  if (state.upcomingEvent && state.turnNumber >= state.upcomingEvent.scheduledTurn) {
    eventsToRun.push({ ...state.upcomingEvent });
    state.upcomingEvent = generateUpcomingEvent(state.modeId, state.turnNumber);
  }

  // 3. シフト実行
  let shifted = false;
  for (const event of eventsToRun) {
    shifted = true;
    const before = cloneBoard(state.board);
    const shiftRes = applyShift(state.board, event);
    soundEngine.playShift();
    showToast(shiftRes.description, 'shift', 1100);
    addLog(`⚡ ${shiftRes.description}`, 'shift');

    await animateShift(before, shiftRes, event);
    state.board = shiftRes.board;
    renderAll({ flashCells: shiftRes.affectedCells });
    await sleep(220);
  }

  // 4. 移動後の連鎖反転（オートフリップ）
  if (shifted && state.cascadeEnabled) {
    const cascade = resolveCascadeFlips(state.board, mover);
    if (cascade.flipped.length > 0) {
      state.board = cascade.board;
      soundEngine.playCascade(cascade.flipped.length);
      const msg = `連鎖反転！ ${cascade.flipped.length}枚が追加で裏返った！`;
      showToast(msg, 'cascade', 1300);
      addLog(`🔥 ${msg}`, 'cascade');
      renderAll({
        cascades: new Set(cascade.flipped.map(([fr, fc]) => triggerKey(fr, fc))),
      });
      await sleep(460);
    }
  }

  // 5. 次の手番 & パス / 終局判定
  const nextPlayer = opponentOf(mover);
  const nextMoves = getValidMoves(state.board, nextPlayer);
  const moverMoves = getValidMoves(state.board, mover);

  if (nextMoves.length > 0) {
    state.currentPlayer = nextPlayer;
  } else if (moverMoves.length > 0) {
    state.currentPlayer = mover;
    soundEngine.playPass();
    showToast(`${playerName(nextPlayer)}は置ける場所がないためパス！`, 'shift', 1400);
    addLog(`${playerName(nextPlayer)}：合法手なしのためパス`, 'normal');
  } else {
    finishGame();
    state.busy = false;
    renderAll();
    return;
  }

  state.busy = false;
  renderAll();

  if (isCpuTurn()) {
    setTimeout(runCpuTurn, 420);
  }
}

async function runCpuTurn() {
  if (!isCpuTurn() || state.busy) return;
  const mode = GAME_MODES[state.modeId];
  const move = chooseBestMove({
    board: state.board,
    player: state.currentPlayer,
    difficulty: state.opponent === 'cpu-easy' ? 'easy' : 'normal',
    cascadeEnabled: state.cascadeEnabled,
    triggers: state.triggers,
    upcomingEvent: state.upcomingEvent,
    turnNumber: state.turnNumber,
    comboTiltMin: mode.comboTiltMin,
  });
  if (move) {
    await executeTurn(move.row, move.col);
  }
}

function finishGame() {
  state.gameOver = true;
  soundEngine.playGameOver();
  const counts = countDiscs(state.board);
  const winner = getWinner(state.board);
  elFinalBlack.textContent = String(counts.black);
  elFinalWhite.textContent = String(counts.white);
  if (winner === 'black') elGameOverTitle.textContent = '黒の勝利！';
  else if (winner === 'white') elGameOverTitle.textContent = '白の勝利！';
  else elGameOverTitle.textContent = '引き分け！';
  elGameOver.hidden = false;
  addLog(`対局終了：黒 ${counts.black} - 白 ${counts.white}（${elGameOverTitle.textContent}）`, 'shift');
}

// Event bindings
elBtnReset.addEventListener('click', () => startNewGame(state.modeId));
elBtnPlayAgain.addEventListener('click', () => startNewGame(state.modeId));
elBtnUndo.addEventListener('click', undoMove);

elBtnSound.addEventListener('click', () => {
  soundEngine.enabled = !soundEngine.enabled;
  elBtnSound.textContent = soundEngine.enabled ? '🔊' : '🔇';
  elBtnSound.title = soundEngine.enabled ? 'サウンドON' : 'サウンドOFF';
});

elSelectOpponent.addEventListener('change', (e) => {
  state.opponent = e.target.value;
  renderAll();
  if (isCpuTurn() && !state.busy) {
    setTimeout(runCpuTurn, 420);
  }
});

elToggleCascade.addEventListener('change', (e) => {
  state.cascadeEnabled = e.target.checked;
});

elToggleHints.addEventListener('change', (e) => {
  state.hintsEnabled = e.target.checked;
  renderBoard();
});

const openRules = () => { elRulesModal.hidden = false; };
const closeRules = () => { elRulesModal.hidden = true; };
elBtnRules.addEventListener('click', openRules);
elBtnCloseRules.addEventListener('click', closeRules);
elBtnRulesOk.addEventListener('click', closeRules);
elRulesModal.addEventListener('click', (e) => {
  if (e.target === elRulesModal) closeRules();
});

// Initialize
startNewGame('hybrid');
