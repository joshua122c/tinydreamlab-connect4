import test from "node:test";
import assert from "node:assert/strict";
import { chooseAiColumn } from "../src/aiLogic.ts";
import { PLAYER_A, PLAYER_B, createEmptyBoard, dropDisc, type Board } from "../src/gameLogic.ts";

function playMoves(moves: Array<[number, typeof PLAYER_A | typeof PLAYER_B]>): Board {
  let board = createEmptyBoard();

  for (const [column, player] of moves) {
    const result = dropDisc(board, column, player);
    assert.ok(result);
    board = result.board;
  }

  return board;
}

test("easy AI chooses a valid column", () => {
  const board = createEmptyBoard();

  assert.equal(chooseAiColumn(board, PLAYER_B, "easy", () => 0), 0);
  assert.equal(chooseAiColumn(board, PLAYER_B, "easy", () => 0.99), 6);
});

test("medium AI takes an immediate winning move", () => {
  const board = playMoves([
    [0, PLAYER_B],
    [1, PLAYER_B],
    [2, PLAYER_B],
  ]);

  assert.equal(chooseAiColumn(board, PLAYER_B, "medium", () => 0.5), 3);
});

test("medium AI blocks the opponent immediate win", () => {
  const board = playMoves([
    [0, PLAYER_A],
    [1, PLAYER_A],
    [2, PLAYER_A],
  ]);

  assert.equal(chooseAiColumn(board, PLAYER_B, "medium", () => 0.5), 3);
});

test("hard AI also blocks a direct threat", () => {
  const board = playMoves([
    [3, PLAYER_A],
    [4, PLAYER_A],
    [5, PLAYER_A],
  ]);

  assert.equal(chooseAiColumn(board, PLAYER_B, "hard", () => 0.5), 2);
});
