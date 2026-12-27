/**
 * シフト・リバーシ：CPU AI
 * 移動ギミック・連鎖反転を実際にシミュレーションしてから盤面評価を行います。
 */

import {
  BOARD_SIZE,
  applyMove,
  getValidMoves,
  opponentOf,
} from './reversiLogic.js';
import {
  applyShift,
  resolveCascadeFlips,
  triggerKey,
} from './shiftEngine.js';

// オセロの標準的な位置重みテーブル
const WEIGHT_TABLE = [
  [120, -25, 20,  5,  5, 20, -25, 120],
  [-25, -45, -5, -5, -5, -5, -45, -25],
  [ 20,  -5, 15,  3,  3, 15,  -5,  20],
  [  5,  -5,  3,  3,  3,  3,  -5,   5],
  [  5,  -5,  3,  3,  3,  3,  -5,   5],
  [ 20,  -5, 15,  3,  3, 15,  -5,  20],
  [-25, -45, -5, -5, -5, -5, -45, -25],
  [120, -25, 20,  5,  5, 20, -25, 120],
];

/**
 * 盤面を player 視点で評価する
 */
export function evaluateBoard(board, player) {
  const opp = opponentOf(player);
  let score = 0;
  let myCount = 0;
  let oppCount = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r][c];
      if (cell === player) {
        score += WEIGHT_TABLE[r][c];
        myCount++;
      } else if (cell === opp) {
        score -= WEIGHT_TABLE[r][c];
        oppCount++;
      }
    }
  }

  // 終盤は石数差を重視
  const filled = myCount + oppCount;
  if (filled > 48) {
    score += (myCount - oppCount) * 6;
  }

  // 機動性（次の合法手数）
  const myMoves = getValidMoves(board, player).length;
  const oppMoves = getValidMoves(board, opp).length;
  score += (myMoves - oppMoves) * 4;

  return score;
}

/**
 * CPU の着手を選択
 * @param {object} params
 * @param {'easy'|'normal'} params.difficulty
 * @param {boolean} params.cascadeEnabled
 * @param {object} params.triggers
 * @param {object|null} params.upcomingEvent
 * @param {number} params.turnNumber
 * @param {number} params.comboTiltMin
 */
export function chooseBestMove({
  board,
  player,
  difficulty = 'normal',
  cascadeEnabled = true,
  triggers = {},
  upcomingEvent = null,
  turnNumber = 0,
  comboTiltMin = 0,
  rng = Math.random,
}) {
  const moves = getValidMoves(board, player);
  if (moves.length === 0) return null;

  if (difficulty === 'easy') {
    return moves[Math.floor(rng() * moves.length)];
  }

  let bestScore = -Infinity;
  let bestMoves = [];

  for (const move of moves) {
    const applied = applyMove(board, move.row, move.col, player);
    if (!applied) continue;

    let simBoard = applied.board;
    let shifted = false;

    // 1. トリガーマスのシミュレーション
    const trig = triggers[triggerKey(move.row, move.col)];
    if (trig) {
      const event = {
        source: 'trigger_cell',
        kind: trig.kind,
        row: move.row,
        col: move.col,
      };
      simBoard = applyShift(simBoard, event).board;
      shifted = true;
    }

    // 2. ターンタイマーイベントのシミュレーション
    const nextTurn = turnNumber + 1;
    if (upcomingEvent && nextTurn === upcomingEvent.scheduledTurn) {
      simBoard = applyShift(simBoard, upcomingEvent).board;
      shifted = true;
    }

    // 3. 大技コンボティルト（簡易予測なしでも十分強い）
    if (!shifted && comboTiltMin > 0 && applied.flips.length >= comboTiltMin) {
      shifted = true;
    }

    // 4. 連鎖反転
    if (shifted && cascadeEnabled) {
      simBoard = resolveCascadeFlips(simBoard, player).board;
    }

    const score = evaluateBoard(simBoard, player) + rng() * 2;
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [move];
    } else if (score === bestScore) {
      bestMoves.push(move);
    }
  }

  return bestMoves[Math.floor(rng() * bestMoves.length)] || moves[0];
}
