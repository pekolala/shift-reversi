/**
 * シフト・リバーシ：盤面移動エンジン
 * 行・列ループスライド、局所/全体回転、外周リング回転、重力ティルト、
 * 移動後の連鎖反転（オートフリップ）、予告イベント生成を担当します。
 */

import { BOARD_SIZE, cloneBoard, createEmptyBoard, opponentOf } from './reversiLogic.js';

export const SHIFT_META = {
  row_left: { label: '左スライド', short: '←', icon: '⬅', scope: 'row', color: 'cyan' },
  row_right: { label: '右スライド', short: '→', icon: '➡', scope: 'row', color: 'cyan' },
  col_up: { label: '上スライド', short: '↑', icon: '⬆', scope: 'col', color: 'cyan' },
  col_down: { label: '下スライド', short: '↓', icon: '⬇', scope: 'col', color: 'cyan' },
  rotate_cw_4x4: { label: '中央4×4右回転', short: '↻4', icon: '↻', scope: 'center4', color: 'amber' },
  rotate_ccw_4x4: { label: '中央4×4左回転', short: '↺4', icon: '↺', scope: 'center4', color: 'amber' },
  rotate_cw_all: { label: '全体右90°回転', short: '↻全', icon: '⟳', scope: 'all', color: 'amber' },
  rotate_ccw_all: { label: '全体左90°回転', short: '↺全', icon: '⟲', scope: 'all', color: 'amber' },
  ring_cw: { label: '外周リング右回転', short: '◎↻', icon: '◎', scope: 'ring', color: 'emerald' },
  ring_ccw: { label: '外周リング左回転', short: '◎↺', icon: '◎', scope: 'ring', color: 'emerald' },
  tilt_up: { label: '重力ティルト↑', short: '⇑', icon: '⇑', scope: 'all', color: 'rose' },
  tilt_down: { label: '重力ティルト↓', short: '⇓', icon: '⇓', scope: 'all', color: 'rose' },
  tilt_left: { label: '重力ティルト←', short: '⇐', icon: '⇐', scope: 'all', color: 'rose' },
  tilt_right: { label: '重力ティルト→', short: '⇒', icon: '⇒', scope: 'all', color: 'rose' },
};

export const GAME_MODES = {
  hybrid: {
    id: 'hybrid',
    name: 'ハイブリッド',
    description: 'トリガーマス＋4ターンごとの予兆シフト',
    hasTriggers: true,
    timerInterval: 4,
    comboTiltMin: 0,
  },
  trigger: {
    id: 'trigger',
    name: 'トリガー戦略',
    description: 'ランダムなし。ギミックマスのみの読み合い',
    hasTriggers: true,
    timerInterval: 0,
    comboTiltMin: 0,
  },
  gravity: {
    id: 'gravity',
    name: '重力ティルト',
    description: '3枚以上反転 or 3ターンごとに全石が滑る',
    hasTriggers: false,
    timerInterval: 3,
    comboTiltMin: 3,
  },
  chaos: {
    id: 'chaos',
    name: 'カオス予兆',
    description: '2ターンごとに多彩な全体ギミックが発生',
    hasTriggers: true,
    timerInterval: 2,
    comboTiltMin: 4,
  },
  classic: {
    id: 'classic',
    name: 'クラシック',
    description: '盤面が動かない通常の8×8オセロ',
    hasTriggers: false,
    timerInterval: 0,
    comboTiltMin: 0,
  },
};

/**
 * トリガーマップキー生成
 */
export function triggerKey(row, col) {
  return `${row},${col}`;
}

/**
 * モードに応じた初期ギミックマス配置を生成（点対称で公平）
 * @returns {Record<string, { kind: string, row: number, col: number, usesLeft: number | null }>}
 */
export function createInitialTriggers(modeId) {
  const mode = GAME_MODES[modeId] || GAME_MODES.hybrid;
  if (!mode.hasTriggers) return {};

  const triggers = {};
  const add = (row, col, kind) => {
    triggers[triggerKey(row, col)] = { kind, row, col, usesLeft: null };
  };

  if (modeId === 'chaos') {
    add(1, 2, 'row_right');
    add(6, 5, 'row_left');
    add(2, 6, 'col_down');
    add(5, 1, 'col_up');
    add(2, 2, 'rotate_cw_4x4');
    add(5, 5, 'rotate_ccw_4x4');
    add(0, 3, 'ring_cw');
    add(7, 4, 'ring_ccw');
  } else {
    // hybrid / trigger: 公平で読みやすい対称6マス
    add(1, 2, 'row_right');
    add(6, 5, 'row_left');
    add(2, 6, 'col_down');
    add(5, 1, 'col_up');
    add(2, 2, 'rotate_cw_4x4');
    add(5, 5, 'rotate_ccw_4x4');
  }
  return triggers;
}

/**
 * 次のシフトイベントの予告を生成
 */
export function generateUpcomingEvent(modeId, turnCount = 0, rng = Math.random) {
  const mode = GAME_MODES[modeId] || GAME_MODES.hybrid;
  if (!mode.timerInterval) return null;

  let pool;
  if (modeId === 'gravity') {
    pool = ['tilt_left', 'tilt_right', 'tilt_up', 'tilt_down'];
  } else if (modeId === 'chaos') {
    pool = [
      'tilt_left', 'tilt_right', 'tilt_up', 'tilt_down',
      'rotate_cw_all', 'rotate_ccw_all',
      'ring_cw', 'ring_ccw',
      'rotate_cw_4x4', 'rotate_ccw_4x4',
      'row_right', 'row_left', 'col_down', 'col_up',
    ];
  } else {
    // hybrid
    pool = [
      'tilt_left', 'tilt_right', 'tilt_up', 'tilt_down',
      'ring_cw', 'ring_ccw',
      'rotate_cw_all', 'rotate_ccw_all',
    ];
  }

  const kind = pool[Math.floor(rng() * pool.length)];
  const event = {
    source: 'turn_timer',
    kind,
    turnsUntil: mode.timerInterval,
    scheduledTurn: turnCount + mode.timerInterval,
  };

  if (kind === 'row_left' || kind === 'row_right') {
    event.row = 1 + Math.floor(rng() * (BOARD_SIZE - 2));
  } else if (kind === 'col_up' || kind === 'col_down') {
    event.col = 1 + Math.floor(rng() * (BOARD_SIZE - 2));
  }

  return event;
}

/**
 * 外周リングの座標を時計回りの順序で取得（28マス）
 */
export function getOuterRingCoords() {
  const coords = [];
  const last = BOARD_SIZE - 1;
  for (let c = 0; c <= last; c++) coords.push([0, c]);
  for (let r = 1; r <= last; r++) coords.push([r, last]);
  for (let c = last - 1; c >= 0; c--) coords.push([last, c]);
  for (let r = last - 1; r >= 1; r--) coords.push([r, 0]);
  return coords;
}

/**
 * 盤面イベントの説明文を生成
 */
export function describeShiftEvent(event) {
  if (!event) return '';
  const meta = SHIFT_META[event.kind];
  if (!meta) return '盤面がシフト！';
  if (event.kind === 'row_left') return `${event.row + 1}行目が左へ1マススライド！`;
  if (event.kind === 'row_right') return `${event.row + 1}行目が右へ1マススライド！`;
  if (event.kind === 'col_up') return `${event.col + 1}列目が上へ1マススライド！`;
  if (event.kind === 'col_down') return `${event.col + 1}列目が下へ1マススライド！`;
  if (event.kind === 'rotate_cw_4x4') return '中央4×4エリアが時計回りに90°回転！';
  if (event.kind === 'rotate_ccw_4x4') return '中央4×4エリアが反時計回りに90°回転！';
  if (event.kind === 'rotate_cw_all') return '盤面全体が時計回りに90°回転！';
  if (event.kind === 'rotate_ccw_all') return '盤面全体が反時計回りに90°回転！';
  if (event.kind === 'ring_cw') return '外周リングが時計回りに1マス回転！';
  if (event.kind === 'ring_ccw') return '外周リングが反時計回りに1マス回転！';
  if (event.kind === 'tilt_up') return '盤面が上に傾き、全石がスライド！';
  if (event.kind === 'tilt_down') return '盤面が下に傾き、全石がスライド！';
  if (event.kind === 'tilt_left') return '盤面が左に傾き、全石がスライド！';
  if (event.kind === 'tilt_right') return '盤面が右に傾き、全石がスライド！';
  return `${meta.label}！`;
}

/**
 * 盤面を実際に移動させる純粋関数
 * @returns {{ board: Array<Array<string|null>>, moves: Array<{from:[number,number], to:[number,number], disc:string, wrapped?:boolean}>, affectedCells: Set<string>, description: string }}
 */
export function applyShift(board, event) {
  const nextBoard = cloneBoard(board);
  const moves = [];
  const affectedCells = new Set();

  if (!event || !event.kind) {
    return { board: nextBoard, moves, affectedCells, description: '' };
  }

  const { kind } = event;

  if (kind === 'row_left' || kind === 'row_right') {
    const r = event.row ?? 0;
    const dir = kind === 'row_right' ? 1 : -1;
    for (let c = 0; c < BOARD_SIZE; c++) {
      nextBoard[r][c] = null;
      affectedCells.add(triggerKey(r, c));
    }
    for (let c = 0; c < BOARD_SIZE; c++) {
      const disc = board[r][c];
      const nc = (c + dir + BOARD_SIZE) % BOARD_SIZE;
      if (disc !== null) {
        nextBoard[r][nc] = disc;
        moves.push({
          from: [r, c],
          to: [r, nc],
          disc,
          wrapped: (dir === 1 && c === BOARD_SIZE - 1) || (dir === -1 && c === 0),
        });
      }
    }
  } else if (kind === 'col_up' || kind === 'col_down') {
    const c = event.col ?? 0;
    const dir = kind === 'col_down' ? 1 : -1;
    for (let r = 0; r < BOARD_SIZE; r++) {
      nextBoard[r][c] = null;
      affectedCells.add(triggerKey(r, c));
    }
    for (let r = 0; r < BOARD_SIZE; r++) {
      const disc = board[r][c];
      const nr = (r + dir + BOARD_SIZE) % BOARD_SIZE;
      if (disc !== null) {
        nextBoard[nr][c] = disc;
        moves.push({
          from: [r, c],
          to: [nr, c],
          disc,
          wrapped: (dir === 1 && r === BOARD_SIZE - 1) || (dir === -1 && r === 0),
        });
      }
    }
  } else if (kind === 'rotate_cw_4x4' || kind === 'rotate_ccw_4x4') {
    const start = 2;
    const size = 4;
    for (let r = start; r < start + size; r++) {
      for (let c = start; c < start + size; c++) {
        nextBoard[r][c] = null;
        affectedCells.add(triggerKey(r, c));
      }
    }
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const sr = start + r;
        const sc = start + c;
        const disc = board[sr][sc];
        const nr = kind === 'rotate_cw_4x4' ? start + c : start + (size - 1 - c);
        const nc = kind === 'rotate_cw_4x4' ? start + (size - 1 - r) : start + r;
        if (disc !== null) {
          nextBoard[nr][nc] = disc;
          moves.push({ from: [sr, sc], to: [nr, nc], disc });
        }
      }
    }
  } else if (kind === 'rotate_cw_all' || kind === 'rotate_ccw_all') {
    const fresh = createEmptyBoard();
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        affectedCells.add(triggerKey(r, c));
        const disc = board[r][c];
        const nr = kind === 'rotate_cw_all' ? c : BOARD_SIZE - 1 - c;
        const nc = kind === 'rotate_cw_all' ? BOARD_SIZE - 1 - r : r;
        if (disc !== null) {
          fresh[nr][nc] = disc;
          moves.push({ from: [r, c], to: [nr, nc], disc });
        }
      }
    }
    return {
      board: fresh,
      moves,
      affectedCells,
      description: describeShiftEvent(event),
    };
  } else if (kind === 'ring_cw' || kind === 'ring_ccw') {
    const coords = getOuterRingCoords();
    const len = coords.length;
    const step = kind === 'ring_cw' ? 1 : -1;
    for (const [r, c] of coords) {
      nextBoard[r][c] = null;
      affectedCells.add(triggerKey(r, c));
    }
    for (let i = 0; i < len; i++) {
      const [r, c] = coords[i];
      const [nr, nc] = coords[(i + step + len) % len];
      const disc = board[r][c];
      if (disc !== null) {
        nextBoard[nr][nc] = disc;
        moves.push({ from: [r, c], to: [nr, nc], disc });
      }
    }
  } else if (kind === 'tilt_left' || kind === 'tilt_right') {
    const toRight = kind === 'tilt_right';
    for (let r = 0; r < BOARD_SIZE; r++) {
      const items = [];
      for (let c = 0; c < BOARD_SIZE; c++) {
        nextBoard[r][c] = null;
        affectedCells.add(triggerKey(r, c));
        if (board[r][c] !== null) {
          items.push({ c, disc: board[r][c] });
        }
      }
      if (toRight) {
        let target = BOARD_SIZE - 1;
        for (let i = items.length - 1; i >= 0; i--) {
          nextBoard[r][target] = items[i].disc;
          if (items[i].c !== target) {
            moves.push({ from: [r, items[i].c], to: [r, target], disc: items[i].disc });
          }
          target--;
        }
      } else {
        let target = 0;
        for (let i = 0; i < items.length; i++) {
          nextBoard[r][target] = items[i].disc;
          if (items[i].c !== target) {
            moves.push({ from: [r, items[i].c], to: [r, target], disc: items[i].disc });
          }
          target++;
        }
      }
    }
  } else if (kind === 'tilt_up' || kind === 'tilt_down') {
    const toDown = kind === 'tilt_down';
    for (let c = 0; c < BOARD_SIZE; c++) {
      const items = [];
      for (let r = 0; r < BOARD_SIZE; r++) {
        nextBoard[r][c] = null;
        affectedCells.add(triggerKey(r, c));
        if (board[r][c] !== null) {
          items.push({ r, disc: board[r][c] });
        }
      }
      if (toDown) {
        let target = BOARD_SIZE - 1;
        for (let i = items.length - 1; i >= 0; i--) {
          nextBoard[target][c] = items[i].disc;
          if (items[i].r !== target) {
            moves.push({ from: [items[i].r, c], to: [target, c], disc: items[i].disc });
          }
          target--;
        }
      } else {
        let target = 0;
        for (let i = 0; i < items.length; i++) {
          nextBoard[target][c] = items[i].disc;
          if (items[i].r !== target) {
            moves.push({ from: [items[i].r, c], to: [target, c], disc: items[i].disc });
          }
          target++;
        }
      }
    }
  }

  return {
    board: nextBoard,
    moves,
    affectedCells,
    description: describeShiftEvent(event),
  };
}

/**
 * 移動後に「activePlayer の石で相手石を挟んでいるライン」を自動反転する連鎖処理
 * @returns {{ board: Array<Array<string|null>>, flipped: Array<[number, number]> }}
 */
export function resolveCascadeFlips(board, activePlayer, maxRounds = 4) {
  const nextBoard = cloneBoard(board);
  const opp = opponentOf(activePlayer);
  const allFlipped = [];

  for (let round = 0; round < maxRounds; round++) {
    const toFlip = new Set();

    // 水平・垂直・斜めの4軸をスキャン
    const axes = [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1],
    ];

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (nextBoard[r][c] !== activePlayer) continue;
        for (const [dr, dc] of axes) {
          let nr = r + dr;
          let nc = c + dc;
          const segment = [];
          while (
            nr >= 0 && nr < BOARD_SIZE &&
            nc >= 0 && nc < BOARD_SIZE &&
            nextBoard[nr][nc] === opp
          ) {
            segment.push([nr, nc]);
            nr += dr;
            nc += dc;
          }
          if (
            segment.length > 0 &&
            nr >= 0 && nr < BOARD_SIZE &&
            nc >= 0 && nc < BOARD_SIZE &&
            nextBoard[nr][nc] === activePlayer
          ) {
            for (const [fr, fc] of segment) {
              toFlip.add(triggerKey(fr, fc));
            }
          }
        }
      }
    }

    if (toFlip.size === 0) break;

    for (const key of toFlip) {
      const [fr, fc] = key.split(',').map(Number);
      nextBoard[fr][fc] = activePlayer;
      allFlipped.push([fr, fc]);
    }
  }

  return { board: nextBoard, flipped: allFlipped };
}

/**
 * ホバー時の影響プレビュー座標を取得
 */
export function getPreviewAffectedCells(event) {
  const set = new Set();
  if (!event) return set;
  const { kind } = event;
  if (kind === 'row_left' || kind === 'row_right') {
    const r = event.row ?? 0;
    for (let c = 0; c < BOARD_SIZE; c++) set.add(triggerKey(r, c));
  } else if (kind === 'col_up' || kind === 'col_down') {
    const c = event.col ?? 0;
    for (let r = 0; r < BOARD_SIZE; r++) set.add(triggerKey(r, c));
  } else if (kind === 'rotate_cw_4x4' || kind === 'rotate_ccw_4x4') {
    for (let r = 2; r < 6; r++) {
      for (let c = 2; c < 6; c++) set.add(triggerKey(r, c));
    }
  } else if (kind === 'ring_cw' || kind === 'ring_ccw') {
    for (const [r, c] of getOuterRingCoords()) set.add(triggerKey(r, c));
  } else {
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) set.add(triggerKey(r, c));
    }
  }
  return set;
}
