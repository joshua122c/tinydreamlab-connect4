import {
  COLS,
  CONNECT_LENGTH,
  EMPTY,
  ROWS,
  checkDraw,
  checkWinner,
  dropDisc,
  getOpponent,
  getValidColumns,
  type Board,
  type Cell,
  type Player,
} from "./gameLogic.ts";

export type AIDifficulty = "easy" | "medium" | "hard";

export const AI_DIFFICULTY_LABELS: Record<AIDifficulty, string> = {
  easy: "初級",
  medium: "中級",
  hard: "高級",
};

const CENTER_ORDER = [3, 2, 4, 1, 5, 0, 6] as const;
const HARD_SEARCH_DEPTH = 5;
const WIN_SCORE = 1_000_000;

function orderedValidColumns(board: Board): number[] {
  const valid = new Set(getValidColumns(board));
  return CENTER_ORDER.filter((column) => valid.has(column));
}

function randomColumn(columns: number[], random: () => number): number | null {
  if (columns.length === 0) return null;
  const index = Math.min(columns.length - 1, Math.floor(random() * columns.length));
  return columns[index];
}

function findWinningColumn(board: Board, player: Player): number | null {
  for (const column of orderedValidColumns(board)) {
    const result = dropDisc(board, column, player);
    if (result && checkWinner(result.board).winner === player) return column;
  }

  return null;
}

function scoreWindow(window: Cell[], aiPlayer: Player): number {
  const opponent = getOpponent(aiPlayer);
  const aiCount = window.filter((cell) => cell === aiPlayer).length;
  const opponentCount = window.filter((cell) => cell === opponent).length;
  const emptyCount = window.filter((cell) => cell === EMPTY).length;

  if (aiCount > 0 && opponentCount > 0) return 0;
  if (aiCount === 4) return 100_000;
  if (opponentCount === 4) return -100_000;
  if (aiCount === 3 && emptyCount === 1) return 120;
  if (aiCount === 2 && emptyCount === 2) return 18;
  if (opponentCount === 3 && emptyCount === 1) return -150;
  if (opponentCount === 2 && emptyCount === 2) return -24;

  return 0;
}

function evaluateBoard(board: Board, aiPlayer: Player): number {
  let score = 0;
  const centerColumn = Math.floor(COLS / 2);
  const centerCount = board.filter((row) => row[centerColumn] === aiPlayer).length;
  score += centerCount * 9;

  for (let row = 0; row < ROWS; row += 1) {
    for (let column = 0; column <= COLS - CONNECT_LENGTH; column += 1) {
      score += scoreWindow(board[row].slice(column, column + CONNECT_LENGTH), aiPlayer);
    }
  }

  for (let column = 0; column < COLS; column += 1) {
    for (let row = 0; row <= ROWS - CONNECT_LENGTH; row += 1) {
      score += scoreWindow(
        Array.from({ length: CONNECT_LENGTH }, (_, index) => board[row + index][column]),
        aiPlayer,
      );
    }
  }

  for (let row = 0; row <= ROWS - CONNECT_LENGTH; row += 1) {
    for (let column = 0; column <= COLS - CONNECT_LENGTH; column += 1) {
      score += scoreWindow(
        Array.from({ length: CONNECT_LENGTH }, (_, index) => board[row + index][column + index]),
        aiPlayer,
      );
    }
  }

  for (let row = 0; row <= ROWS - CONNECT_LENGTH; row += 1) {
    for (let column = CONNECT_LENGTH - 1; column < COLS; column += 1) {
      score += scoreWindow(
        Array.from({ length: CONNECT_LENGTH }, (_, index) => board[row + index][column - index]),
        aiPlayer,
      );
    }
  }

  return score;
}

function centerDistance(column: number): number {
  return Math.abs(column - Math.floor(COLS / 2));
}

function isBetterColumn(column: number, bestColumn: number | null): boolean {
  return bestColumn === null || centerDistance(column) < centerDistance(bestColumn);
}

function minimax(
  board: Board,
  depth: number,
  currentPlayer: Player,
  aiPlayer: Player,
  alpha: number,
  beta: number,
): { score: number; column: number | null } {
  const winner = checkWinner(board).winner;
  if (winner === aiPlayer) return { score: WIN_SCORE + depth, column: null };
  if (winner === getOpponent(aiPlayer)) return { score: -WIN_SCORE - depth, column: null };
  if (checkDraw(board)) return { score: 0, column: null };
  if (depth === 0) return { score: evaluateBoard(board, aiPlayer), column: null };

  const validColumns = orderedValidColumns(board);
  const isMaximizing = currentPlayer === aiPlayer;
  let bestColumn: number | null = validColumns[0] ?? null;
  let bestScore = isMaximizing ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;

  for (const column of validColumns) {
    const result = dropDisc(board, column, currentPlayer);
    if (!result) continue;

    const next = minimax(result.board, depth - 1, getOpponent(currentPlayer), aiPlayer, alpha, beta);

    if (isMaximizing) {
      if (next.score > bestScore || (next.score === bestScore && isBetterColumn(column, bestColumn))) {
        bestScore = next.score;
        bestColumn = column;
      }
      alpha = Math.max(alpha, bestScore);
    } else {
      if (next.score < bestScore || (next.score === bestScore && isBetterColumn(column, bestColumn))) {
        bestScore = next.score;
        bestColumn = column;
      }
      beta = Math.min(beta, bestScore);
    }

    if (beta <= alpha) break;
  }

  return { score: bestScore, column: bestColumn };
}

export function chooseAiColumn(
  board: Board,
  aiPlayer: Player,
  difficulty: AIDifficulty,
  random: () => number = Math.random,
): number | null {
  const validColumns = getValidColumns(board);
  if (validColumns.length === 0) return null;

  if (difficulty === "easy") return randomColumn(validColumns, random);

  const winningColumn = findWinningColumn(board, aiPlayer);
  if (winningColumn !== null) return winningColumn;

  const blockingColumn = findWinningColumn(board, getOpponent(aiPlayer));
  if (blockingColumn !== null) return blockingColumn;

  if (difficulty === "medium") return randomColumn(orderedValidColumns(board), random);

  return minimax(
    board,
    HARD_SEARCH_DEPTH,
    aiPlayer,
    aiPlayer,
    Number.NEGATIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  ).column;
}
