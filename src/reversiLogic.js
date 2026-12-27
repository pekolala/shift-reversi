/**
 * シフト・リバーシ：通常オセロの純粋ロジック
 * UI から完全に分離しているため Node.js で直接テスト可能です。
 */

export const BOARD_SIZE = 8;

export const DIRECTIONS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

/**
 * 相手の色を返す
 * @param {'black' | 'white'} player
 * @returns {'black' | 'white'}
 */
export function opponentOf(player) {
  return player === 'black' ? 'white' : 'black';
}

/**
 * 座標が盤面内かどうか判定
 * @param {number} r
 * @param {number} c
 */
export function inBounds(r, c) {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

/**
 * 空の 8x8 盤面を生成
 * @returns {Array<Array<'black' | 'white' | null>>}
 */
export function createEmptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null)
  );
}

/**
 * 初期配置（中央4石）の盤面を生成
 */
export function createInitialBoard() {
  const board = createEmptyBoard();
  board[3][3] = 'white';
  board[3][4] = 'black';
  board[4][3] = 'black';
  board[4][4] = 'white';
  return board;
}

/**
 * 盤面をディープコピー
 */
export function cloneBoard(board) {
  return board.map((row) => row.slice());
}

/**
 * 特定のマス (row, col) に player が置いたときに裏返る石の座標リストを返す
 * @returns {Array<[number, number]>}
 */
export function getFlips(board, row, col, player) {
  if (!inBounds(row, col) || board[row][col] !== null) return [];
  const opp = opponentOf(player);
  const flips = [];

  for (const [dr, dc] of DIRECTIONS) {
    let r = row + dr;
    let c = col + dc;
    const line = [];
    while (inBounds(r, c) && board[r][c] === opp) {
      line.push([r, c]);
      r += dr;
      c += dc;
    }
    if (line.length > 0 && inBounds(r, c) && board[r][c] === player) {
      flips.push(...line);
    }
  }
  return flips;
}

/**
 * player が現在置ける合法手の一覧を返す
 * @returns {Array<{row: number, col: number, flips: Array<[number, number]>}>}
 */
export function getValidMoves(board, player) {
  const moves = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] !== null) continue;
      const flips = getFlips(board, r, c, player);
      if (flips.length > 0) {
        moves.push({ row: r, col: c, flips });
      }
    }
  }
  return moves;
}

/**
 * 石を置いて反転した新しい盤面と反転座標を返す（元盤面は破壊しない）
 */
export function applyMove(board, row, col, player) {
  const flips = getFlips(board, row, col, player);
  if (flips.length === 0) {
    return null;
  }
  const nextBoard = cloneBoard(board);
  nextBoard[row][col] = player;
  for (const [fr, fc] of flips) {
    nextBoard[fr][fc] = player;
  }
  return { board: nextBoard, flips };
}

/**
 * 黒・白・空マスの数を集計
 */
export function countDiscs(board) {
  let black = 0;
  let white = 0;
  let empty = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r][c];
      if (cell === 'black') black++;
      else if (cell === 'white') white++;
      else empty++;
    }
  }
  return { black, white, empty };
}

/**
 * 勝敗を判定（終局時または現時点のリード）
 */
export function getWinner(board) {
  const { black, white } = countDiscs(board);
  if (black > white) return 'black';
  if (white > black) return 'white';
  return 'draw';
}
