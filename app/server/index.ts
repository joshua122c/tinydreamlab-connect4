import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import {
  PLAYER_A,
  PLAYER_B,
  applyMove,
  createInitialGameState,
  getAvailableRow,
  getOpponent,
  undoGameMove,
  type GameState,
  type Player,
} from "../src/gameLogic.ts";

type OnlinePlayer = {
  socketId: string;
  name: string;
  player: Player;
};

type Room = {
  code: string;
  game: GameState;
  players: OnlinePlayer[];
  hostSocketId: string;
  startingPlayer: Player;
  pendingUndo: {
    requestedBySocketId: string;
    requesterPlayer: Player;
  } | null;
};

type PublicRoomState = {
  roomCode: string;
  players: Array<{
    name: string;
    player: Player;
  }>;
  hostPlayer: Player | null;
  pendingUndo: {
    requesterPlayer: Player;
    requesterName: string;
  } | null;
  game: GameState;
};

const PORT = Number(process.env.PORT ?? 3001);
const ROOM_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const rooms = new Map<string, Room>();

function parseClientOrigins(value: string | undefined): string | string[] {
  if (!value || value.trim() === "" || value.trim() === "*") return "*";

  const origins = value
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  return origins.length > 0 ? origins : "*";
}

const app = express();
app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: parseClientOrigins(process.env.CLIENT_ORIGIN),
  },
});

function normalizeName(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 12) : fallback;
}

function normalizeRoomCode(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const code = Array.from({ length: 5 }, () => ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)]).join("");
    if (!rooms.has(code)) return code;
  }

  throw new Error("Unable to generate room code");
}

function roomState(room: Room): PublicRoomState {
  const host = room.players.find((player) => player.socketId === room.hostSocketId);
  const undoRequester = room.pendingUndo
    ? room.players.find((player) => player.socketId === room.pendingUndo?.requestedBySocketId)
    : undefined;

  return {
    roomCode: room.code,
    players: room.players
      .slice()
      .sort((a, b) => a.player - b.player)
      .map(({ name, player }) => ({ name, player })),
    hostPlayer: host?.player ?? null,
    pendingUndo:
      room.pendingUndo && undoRequester
        ? {
            requesterPlayer: room.pendingUndo.requesterPlayer,
            requesterName: undoRequester.name,
          }
        : null,
    game: room.game,
  };
}

function emitRoom(room: Room): void {
  io.to(room.code).emit("online:room-state", roomState(room));
}

function removeSocketFromRooms(socketId: string): void {
  for (const room of rooms.values()) {
    const leavingPlayer = room.players.find((player) => player.socketId === socketId);
    const nextPlayers = room.players.filter((player) => player.socketId !== socketId);
    if (nextPlayers.length === room.players.length) continue;

    if (nextPlayers.length === 0) {
      rooms.delete(room.code);
      continue;
    }

    room.players = nextPlayers;
    room.hostSocketId = nextPlayers[0].socketId;
    room.pendingUndo = null;
    room.game = createInitialGameState(room.startingPlayer);
    emitRoom(room);
    if (leavingPlayer) {
      io.to(room.code).emit("online:peer-left", { name: leavingPlayer.name });
    }
  }
}

function joinSocketRoom(socketId: string, room: Room, name: string): Player | null {
  const existing = room.players.find((player) => player.socketId === socketId);
  if (existing) return existing.player;
  if (room.players.length >= 2) return null;

  const occupiedSeats = new Set(room.players.map((entry) => entry.player));
  const player = [PLAYER_A, PLAYER_B].find((seat) => !occupiedSeats.has(seat));
  if (!player) return null;

  room.players.push({ socketId, name, player });
  if (room.players.length === 2) room.game = createInitialGameState(room.startingPlayer);
  return player;
}

io.on("connection", (socket) => {
  socket.on("online:create-room", (payload: { name?: string }) => {
    removeSocketFromRooms(socket.id);

    const code = generateRoomCode();
    const room: Room = {
      code,
      game: createInitialGameState(),
      players: [],
      hostSocketId: socket.id,
      startingPlayer: PLAYER_A,
      pendingUndo: null,
    };
    rooms.set(code, room);

    const player = joinSocketRoom(socket.id, room, normalizeName(payload?.name, "玩家 A"));
    socket.join(code);
    socket.emit("online:joined", { roomCode: code, player });
    emitRoom(room);
  });

  socket.on("online:swap-first-player", (payload: { roomCode?: string }) => {
    const code = normalizeRoomCode(payload?.roomCode);
    const room = rooms.get(code);
    if (!room) {
      socket.emit("online:error", "房間不存在。");
      return;
    }

    if (room.hostSocketId !== socket.id) {
      socket.emit("online:error", "只有房主可以交換先手。");
      return;
    }

    if (room.game.status !== "playing" || room.game.history.length > 0) {
      socket.emit("online:error", "本局已經開始。");
      return;
    }

    room.startingPlayer = getOpponent(room.startingPlayer);
    room.game = createInitialGameState(room.startingPlayer);
    room.pendingUndo = null;
    emitRoom(room);
  });

  socket.on("online:restart-game", (payload: { roomCode?: string }) => {
    const code = normalizeRoomCode(payload?.roomCode);
    const room = rooms.get(code);
    if (!room) {
      socket.emit("online:error", "房間不存在。");
      return;
    }

    const player = room.players.find((entry) => entry.socketId === socket.id);
    if (!player) {
      socket.emit("online:error", "你不在這個房間內。");
      return;
    }

    room.game = createInitialGameState(room.startingPlayer);
    room.pendingUndo = null;
    emitRoom(room);
  });

  socket.on("online:join-room", (payload: { roomCode?: string; name?: string }) => {
    const code = normalizeRoomCode(payload?.roomCode);
    const room = rooms.get(code);
    if (!room) {
      socket.emit("online:error", "找不到這個房間。");
      return;
    }

    const player = joinSocketRoom(socket.id, room, normalizeName(payload?.name, "玩家 B"));
    if (player === null) {
      socket.emit("online:error", "房間已滿。");
      return;
    }

    socket.join(code);
    socket.emit("online:joined", { roomCode: code, player });
    emitRoom(room);
  });

  socket.on("online:drop-disc", (payload: { roomCode?: string; column?: number }) => {
    const code = normalizeRoomCode(payload?.roomCode);
    const room = rooms.get(code);
    if (!room) {
      socket.emit("online:error", "房間不存在。");
      return;
    }

    const player = room.players.find((entry) => entry.socketId === socket.id);
    if (!player) {
      socket.emit("online:error", "你不在這個房間內。");
      return;
    }

    if (room.players.length < 2) {
      socket.emit("online:error", "等待第二位玩家加入。");
      return;
    }

    if (room.game.status !== "playing") {
      socket.emit("online:error", "本局已結束。");
      return;
    }

    if (room.game.currentPlayer !== player.player) {
      socket.emit("online:error", "還未輪到你。");
      return;
    }

    const column = payload?.column;
    if (!Number.isInteger(column) || typeof column !== "number" || getAvailableRow(room.game.board, column) === -1) {
      socket.emit("online:error", "這一欄不可落子。");
      return;
    }

    room.game = applyMove(room.game, column);
    room.pendingUndo = null;
    emitRoom(room);
  });

  socket.on("online:request-undo", (payload: { roomCode?: string }) => {
    const code = normalizeRoomCode(payload?.roomCode);
    const room = rooms.get(code);
    if (!room) {
      socket.emit("online:error", "房間不存在。");
      return;
    }

    const player = room.players.find((entry) => entry.socketId === socket.id);
    if (!player) {
      socket.emit("online:error", "你不在這個房間內。");
      return;
    }

    if (room.players.length < 2) {
      socket.emit("online:error", "等待第二位玩家加入。");
      return;
    }

    if (room.game.status !== "playing") {
      socket.emit("online:error", "本局已結束。");
      return;
    }

    if (room.game.history.length === 0) {
      socket.emit("online:error", "目前沒有棋步可以悔棋。");
      return;
    }

    if (room.pendingUndo) {
      socket.emit("online:error", "已經有悔棋請求等待回覆。");
      return;
    }

    room.pendingUndo = {
      requestedBySocketId: socket.id,
      requesterPlayer: player.player,
    };
    emitRoom(room);
  });

  socket.on("online:respond-undo", (payload: { roomCode?: string; accepted?: boolean }) => {
    const code = normalizeRoomCode(payload?.roomCode);
    const room = rooms.get(code);
    if (!room) {
      socket.emit("online:error", "房間不存在。");
      return;
    }

    const player = room.players.find((entry) => entry.socketId === socket.id);
    if (!player) {
      socket.emit("online:error", "你不在這個房間內。");
      return;
    }

    if (!room.pendingUndo) {
      socket.emit("online:error", "目前沒有悔棋請求。");
      return;
    }

    if (room.pendingUndo.requestedBySocketId === socket.id) {
      socket.emit("online:error", "需要由對方回覆悔棋請求。");
      return;
    }

    if (payload?.accepted === true) {
      room.game = undoGameMove(room.game);
    }

    room.pendingUndo = null;
    emitRoom(room);
  });

  socket.on("online:surrender", (payload: { roomCode?: string }) => {
    const code = normalizeRoomCode(payload?.roomCode);
    const room = rooms.get(code);
    if (!room) {
      socket.emit("online:error", "房間不存在。");
      return;
    }

    const player = room.players.find((entry) => entry.socketId === socket.id);
    if (!player) {
      socket.emit("online:error", "你不在這個房間內。");
      return;
    }

    if (room.game.status !== "playing") {
      socket.emit("online:error", "本局已結束。");
      return;
    }

    room.pendingUndo = null;
    room.game = {
      ...room.game,
      status: "surrendered",
      winner: getOpponent(player.player),
      winningCells: [],
      surrenderedBy: player.player,
    };
    emitRoom(room);
  });

  socket.on("online:leave-room", () => {
    removeSocketFromRooms(socket.id);
  });

  socket.on("disconnect", () => {
    removeSocketFromRooms(socket.id);
  });
});

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`Connect Four online server listening on http://0.0.0.0:${PORT}`);
});
