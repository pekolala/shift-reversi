import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  BOARD_SIZE,
  createEmptyBoard,
  createInitialBoard,
  getValidMoves,
  applyMove,
  countDiscs,
  getWinner,
} from '../src/reversiLogic.js';
import {
  applyShift,
  resolveCascadeFlips,
  getOuterRingCoords,
  createInitialTriggers,
  generateUpcomingEvent,
} from '../src/shiftEngine.js';
import { chooseBestMove } from '../src/ai.js';

describe('reversiLogic', () => {
  it('initializes standard 4-disc board with 4 valid moves for black', () => {
    const board = createInitialBoard();
    const counts = countDiscs(board);
    assert.deepEqual(counts, { black: 2, white: 2, empty: 60 });

    const moves = getValidMoves(board, 'black');
    assert.equal(moves.length, 4);
  });

  it('applies a valid move and flips opponent disc', () => {
    const board = createInitialBoard();
    const result = applyMove(board, 2, 3, 'black');
    assert.ok(result);
    assert.equal(result.flips.length, 1);
    assert.deepEqual(result.flips[0], [3, 3]);
    assert.equal(result.board[2][3], 'black');
    assert.equal(result.board[3][3], 'black');
    // Original board stays untouched
    assert.equal(board[2][3], null);
  });

  it('determines winner accurately', () => {
    const board = createEmptyBoard();
    board[0][0] = 'black';
    board[0][1] = 'black';
    board[0][2] = 'white';
    assert.equal(getWinner(board), 'black');
  });
});

describe('shiftEngine', () => {
  it('loops row right shift and preserves disc count', () => {
    const board = createEmptyBoard();
    board[2][0] = 'black';
    board[2][7] = 'white';
    const { board: next, moves } = applyShift(board, { kind: 'row_right', row: 2 });
    assert.equal(next[2][1], 'black');
    assert.equal(next[2][0], 'white');
    assert.equal(countDiscs(next).black, 1);
    assert.equal(countDiscs(next).white, 1);
    assert.equal(moves.some((m) => m.wrapped), true);
  });

  it('loops col up shift and wraps top to bottom', () => {
    const board = createEmptyBoard();
    board[0][4] = 'white';
    board[3][4] = 'black';
    const { board: next } = applyShift(board, { kind: 'col_up', col: 4 });
    assert.equal(next[7][4], 'white');
    assert.equal(next[2][4], 'black');
  });

  it('rotates 4x4 center 4 times back to original board', () => {
    const board = createEmptyBoard();
    board[2][2] = 'black';
    board[2][5] = 'white';
    board[4][3] = 'black';
    let cur = board;
    for (let i = 0; i < 4; i++) {
      cur = applyShift(cur, { kind: 'rotate_cw_4x4' }).board;
    }
    assert.deepEqual(cur, board);
  });

  it('rotates entire board 90 deg CCW and CW as inverses', () => {
    const board = createEmptyBoard();
    board[0][1] = 'black';
    board[6][7] = 'white';
    const cw = applyShift(board, { kind: 'rotate_cw_all' }).board;
    const back = applyShift(cw, { kind: 'rotate_ccw_all' }).board;
    assert.deepEqual(back, board);
  });

  it('rotates outer ring preserving 28 cells and moving corners', () => {
    const ring = getOuterRingCoords();
    assert.equal(ring.length, 28);
    const board = createEmptyBoard();
    board[0][0] = 'black'; // corner moves right to (0,1)
    board[0][7] = 'white'; // corner moves down to (1,7)
    const { board: next } = applyShift(board, { kind: 'ring_cw' });
    assert.equal(next[0][1], 'black');
    assert.equal(next[1][7], 'white');
    assert.equal(next[0][0], null);
  });

  it('applies gravity tilt packing discs toward edge in order', () => {
    const board = createEmptyBoard();
    board[3][1] = 'black';
    board[3][4] = 'white';
    board[3][6] = 'black';
    const { board: next } = applyShift(board, { kind: 'tilt_right' });
    assert.equal(next[3][5], 'black');
    assert.equal(next[3][6], 'white');
    assert.equal(next[3][7], 'black');
    assert.equal(countDiscs(next).black, 2);
    assert.equal(countDiscs(next).white, 1);
  });

  it('resolves cascade flips after shift without infinite loops', () => {
    const board = createEmptyBoard();
    board[3][0] = 'black';
    board[3][1] = 'white';
    board[3][2] = 'white';
    board[3][3] = 'black';
    const { board: next, flipped } = resolveCascadeFlips(board, 'black');
    assert.equal(flipped.length, 2);
    assert.equal(next[3][1], 'black');
    assert.equal(next[3][2], 'black');
  });

  it('generates triggers and upcoming events by mode', () => {
    assert.equal(Object.keys(createInitialTriggers('classic')).length, 0);
    assert.equal(Object.keys(createInitialTriggers('hybrid')).length, 6);
    assert.equal(generateUpcomingEvent('trigger', 0), null);
    const ev = generateUpcomingEvent('hybrid', 0, () => 0.1);
    assert.ok(ev && ev.scheduledTurn === 4);
  });
});

describe('ai', () => {
  it('always returns a valid move for both easy and normal difficulty', () => {
    const board = createInitialBoard();
    const triggers = createInitialTriggers('hybrid');
    const easy = chooseBestMove({ board, player: 'white', difficulty: 'easy', triggers });
    const normal = chooseBestMove({ board, player: 'white', difficulty: 'normal', triggers });
    assert.ok(easy && easy.row >= 0 && easy.row < BOARD_SIZE);
    assert.ok(normal && normal.row >= 0 && normal.row < BOARD_SIZE);
  });
});
