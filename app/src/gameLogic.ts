export const ROWS = 6;
export const COLS = 7;
export const CONNECT_LENGTH = 4;

export const EMPTY = 0;
export const PLAYER_A = 1;
export const PLAYER_B = 2;

export type EmptyCell = typeof EMPTY;
export type Player = typeof PLAYER_A | typeof PLAYER_B;
export type Cell = EmptyCell | Player;
export type Board = Cell[][];
export type GameStatus = "playing" | "won" | "draw" | "surrendered";

export type Move = {
  row: number;
  column: number;
  player: Player;
};

export type WinnerResult = {
  winner: Player | null;
  cells: string[];
};

export type DropResult = {
  board: Board;
  move: Move;
};

export type GameState = {
  board: Board;
  history: Move[];
  currentPlayer: Player;
  status: GameStatus;
  winner: Player | null;
  winningCells: string[];
  lastMove: Move | null;
  surrenderedBy: Player | null;
};

export function createEmptyBoard(): Board {
  return Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(EMPTY));
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => [...row]);
}

export function getAvailableRow(board: Board, column: number): number {
  if (!Number.isInteger(column) || column < 0 || column >= COLS) return -1;

  for (let row = ROWS - 1; row >= 0; row -= 1) {
    if (board[row][column] === EMPTY) return row;
  }

  return -1;
}

export function getValidColumns(board: Board): number[] {
  return Array.from({ length: COLS }, (_, column) => column).filter(
    (column) => getAvailableRow(board, column) !== -1,
  );
}

export function dropDisc(board: Board, column: number, player: Player): DropResult | null {
  const row = getAvailableRow(board, column);
  if (row === -1) return null;

  const nextBoard = cloneBoard(board);
  nextBoard[row][column] = player;

  return {
    board: nextBoard,
    move: { row, column, player },
  };
}

export function checkWinner(board: Board): WinnerResult {
  const directions = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ] as const;

  for (let row = 0; row < ROWS; row += 1) {
    for (let column = 0; column < COLS; column += 1) {
      const player = board[row][column];
      if (player === EMPTY) continue;

      for (const [rowStep, columnStep] of directions) {
        const cells: string[] = [];

        for (let step = 0; step < CONNECT_LENGTH; step += 1) {
          const nextRow = row + rowStep * step;
          const nextColumn = column + columnStep * step;

          if (
            nextRow < 0 ||
            nextRow >= ROWS ||
            nextColumn < 0 ||
            nextColumn >= COLS ||
            board[nextRow][nextColumn] !== player
          ) {
            break;
          }

          cells.push(`${nextRow}-${nextColumn}`);
        }

        if (cells.length === CONNECT_LENGTH) {
          return { winner: player, cells };
        }
      }
    }
  }

  return { winner: null, cells: [] };
}

export function checkDraw(board: Board): boolean {
  return checkWinner(board).winner === null && getValidColumns(board).length === 0;
}

export function getOpponent(player: Player): Player {
  return player === PLAYER_A ? PLAYER_B : PLAYER_A;
}

export function boardFromHistory(history: Move[]): Board {
  return history.reduce((board, move) => {
    const result = dropDisc(board, move.column, move.player);
    return result?.board ?? board;
  }, createEmptyBoard());
}

export function undoLastMove(history: Move[]): {
  board: Board;
  history: Move[];
  currentPlayer: Player;
  lastMove: Move | null;
} {
  const nextHistory = history.slice(0, -1);
  const board = boardFromHistory(nextHistory);
  const currentPlayer = history.length > 0 ? history[history.length - 1].player : PLAYER_A;
  const lastMove = nextHistory.length > 0 ? nextHistory[nextHistory.length - 1] : null;

  return {
    board,
    history: nextHistory,
    currentPlayer,
    lastMove,
  };
}

export function createInitialGameState(firstPlayer: Player = PLAYER_A): GameState {
  return {
    board: createEmptyBoard(),
    history: [],
    currentPlayer: firstPlayer,
    status: "playing",
    winner: null,
    winningCells: [],
    lastMove: null,
    surrenderedBy: null,
  };
}

export function applyMove(state: GameState, column: number): GameState {
  if (state.status !== "playing") return state;

  const result = dropDisc(state.board, column, state.currentPlayer);
  if (!result) return state;

  const history = [...state.history, result.move];
  const winnerResult = checkWinner(result.board);

  if (winnerResult.winner !== null) {
    return {
      ...state,
      board: result.board,
      history,
      status: "won",
      winner: winnerResult.winner,
      winningCells: winnerResult.cells,
      lastMove: result.move,
    };
  }

  if (checkDraw(result.board)) {
    return {
      ...state,
      board: result.board,
      history,
      status: "draw",
      winner: null,
      winningCells: [],
      lastMove: result.move,
    };
  }

  return {
    ...state,
    board: result.board,
    history,
    currentPlayer: getOpponent(state.currentPlayer),
    lastMove: result.move,
  };
}

export function undoGameMove(state: GameState): GameState {
  if (state.status !== "playing" || state.history.length === 0) return state;

  const undone = undoLastMove(state.history);
  return {
    ...state,
    board: undone.board,
    history: undone.history,
    currentPlayer: undone.currentPlayer,
    lastMove: undone.lastMove,
    winner: null,
    winningCells: [],
    surrenderedBy: null,
  };
}

export function surrenderGame(state: GameState): GameState {
  if (state.status !== "playing") return state;

  return {
    ...state,
    status: "surrendered",
    winner: getOpponent(state.currentPlayer),
    winningCells: [],
    surrenderedBy: state.currentPlayer,
  };
}

export function resetGame(firstPlayer: Player = PLAYER_A): GameState {
  return createInitialGameState(firstPlayer);
}
