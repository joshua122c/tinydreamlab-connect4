import test from "node:test";
import assert from "node:assert/strict";
import {
  COLS,
  EMPTY,
  PLAYER_A,
  PLAYER_B,
  ROWS,
  applyMove,
  checkDraw,
  checkWinner,
  createEmptyBoard,
  createInitialGameState,
  dropDisc,
  getValidColumns,
  resetGame,
  surrenderGame,
  undoGameMove,
  type Board,
} from "../src/gameLogic.ts";

function fullDrawBoard(): Board {
  return [
    [PLAYER_A, PLAYER_B, PLAYER_A, PLAYER_B, PLAYER_A, PLAYER_B, PLAYER_A],
    [PLAYER_A, PLAYER_B, PLAYER_A, PLAYER_B, PLAYER_A, PLAYER_B, PLAYER_A],
    [PLAYER_B, PLAYER_A, PLAYER_B, PLAYER_A, PLAYER_B, PLAYER_A, PLAYER_B],
    [PLAYER_B, PLAYER_A, PLAYER_B, PLAYER_A, PLAYER_B, PLAYER_A, PLAYER_B],
    [PLAYER_A, PLAYER_B, PLAYER_A, PLAYER_B, PLAYER_A, PLAYER_B, PLAYER_A],
    [PLAYER_A, PLAYER_B, PLAYER_A, PLAYER_B, PLAYER_A, PLAYER_B, PLAYER_A],
  ];
}

test("board is fixed at 7 columns x 6 rows", () => {
  const board = createEmptyBoard();

  assert.equal(board.length, ROWS);
  assert.ok(board.every((row) => row.length === COLS));
  assert.ok(board.flat().every((cell) => cell === EMPTY));
});

test("disc drops to the lowest empty row in a column", () => {
  const board = createEmptyBoard();

  const firstDrop = dropDisc(board, 3, PLAYER_A);
  assert.ok(firstDrop);
  assert.deepEqual(firstDrop.move, { row: 5, column: 3, player: PLAYER_A });

  const secondDrop = dropDisc(firstDrop.board, 3, PLAYER_B);
  assert.ok(secondDrop);
  assert.deepEqual(secondDrop.move, { row: 4, column: 3, player: PLAYER_B });
});

test("detects horizontal four-in-a-row", () => {
  const board = createEmptyBoard();
  board[5][0] = PLAYER_A;
  board[5][1] = PLAYER_A;
  board[5][2] = PLAYER_A;
  board[5][3] = PLAYER_A;

  assert.deepEqual(checkWinner(board), {
    winner: PLAYER_A,
    cells: ["5-0", "5-1", "5-2", "5-3"],
  });
});

test("detects vertical four-in-a-row", () => {
  const board = createEmptyBoard();
  board[2][4] = PLAYER_B;
  board[3][4] = PLAYER_B;
  board[4][4] = PLAYER_B;
  board[5][4] = PLAYER_B;

  assert.deepEqual(checkWinner(board), {
    winner: PLAYER_B,
    cells: ["2-4", "3-4", "4-4", "5-4"],
  });
});

test("detects down-right diagonal four-in-a-row", () => {
  const board = createEmptyBoard();
  board[2][1] = PLAYER_A;
  board[3][2] = PLAYER_A;
  board[4][3] = PLAYER_A;
  board[5][4] = PLAYER_A;

  assert.deepEqual(checkWinner(board), {
    winner: PLAYER_A,
    cells: ["2-1", "3-2", "4-3", "5-4"],
  });
});

test("detects down-left diagonal four-in-a-row", () => {
  const board = createEmptyBoard();
  board[2][5] = PLAYER_B;
  board[3][4] = PLAYER_B;
  board[4][3] = PLAYER_B;
  board[5][2] = PLAYER_B;

  assert.deepEqual(checkWinner(board), {
    winner: PLAYER_B,
    cells: ["2-5", "3-4", "4-3", "5-2"],
  });
});

test("detects draw on a full board without a winner", () => {
  const board = fullDrawBoard();

  assert.equal(checkWinner(board).winner, null);
  assert.equal(checkDraw(board), true);
});

test("full column cannot accept another disc", () => {
  let board = createEmptyBoard();

  for (let index = 0; index < ROWS; index += 1) {
    const result = dropDisc(board, 0, index % 2 === 0 ? PLAYER_A : PLAYER_B);
    assert.ok(result);
    board = result.board;
  }

  assert.equal(dropDisc(board, 0, PLAYER_A), null);
  assert.deepEqual(getValidColumns(board), [1, 2, 3, 4, 5, 6]);
});

test("undo returns the turn to the player whose disc was removed", () => {
  let state = createInitialGameState();
  state = applyMove(state, 0);
  state = applyMove(state, 1);

  const undone = undoGameMove(state);

  assert.equal(undone.history.length, 1);
  assert.equal(undone.currentPlayer, PLAYER_B);
  assert.equal(undone.board[5][1], EMPTY);
  assert.deepEqual(undone.lastMove, { row: 5, column: 0, player: PLAYER_A });
});

test("surrender ends the game and awards the opponent", () => {
  let state = createInitialGameState();
  state = applyMove(state, 0);

  const surrendered = surrenderGame(state);

  assert.equal(surrendered.status, "surrendered");
  assert.equal(surrendered.surrenderedBy, PLAYER_B);
  assert.equal(surrendered.winner, PLAYER_A);
});

test("reset starts a clean new game", () => {
  let state = createInitialGameState();
  state = applyMove(state, 0);

  const next = resetGame();

  assert.equal(next.history.length, 0);
  assert.equal(next.currentPlayer, PLAYER_A);
  assert.equal(next.status, "playing");
  assert.equal(next.winner, null);
  assert.ok(next.board.flat().every((cell) => cell === EMPTY));
});
