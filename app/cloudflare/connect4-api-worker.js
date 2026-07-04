import { DurableObject } from "cloudflare:workers";
import {
  PLAYER_A,
  PLAYER_B,
  applyMove,
  createInitialGameState,
  getAvailableRow,
  getOpponent,
  undoGameMove,
} from "../src/gameLogic.ts";

const ROOM_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_STORAGE_KEY = "room";
const CORS_HEADERS = {
  "access-control-allow-origin": "https://games.tinydreamlab.com",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "content-type",
};

function normalizeName(value, fallback) {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 12) : fallback;
}

function normalizeRoomCode(value) {
  if (typeof value !== "string") return "";
  return value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

function generateRoomCode() {
  const values = new Uint8Array(5);
  crypto.getRandomValues(values);
  return Array.from(values, (value) => ROOM_CODE_CHARS[value % ROOM_CODE_CHARS.length]).join("");
}

function defaultRoomData(code) {
  return {
    code,
    game: createInitialGameState(),
    startingPlayer: PLAYER_A,
    pendingUndo: null,
    hostSessionId: null,
    created: false,
  };
}

function jsonResponse(body, init = {}) {
  return Response.json(body, {
    ...init,
    headers: {
      ...CORS_HEADERS,
      ...(init.headers ?? {}),
    },
  });
}

function sendEvent(ws, event, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ event, payload }));
  }
}

function socketAttachment(ws) {
  const attachment = ws.deserializeAttachment();
  if (
    attachment &&
    typeof attachment === "object" &&
    typeof attachment.sessionId === "string" &&
    typeof attachment.name === "string" &&
    (attachment.player === PLAYER_A || attachment.player === PLAYER_B)
  ) {
    return attachment;
  }

  return null;
}

export class Connect4Room extends DurableObject {
  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }

    const url = new URL(request.url);
    const mode = url.searchParams.get("mode") === "create" ? "create" : "join";
    const code = normalizeRoomCode(url.searchParams.get("roomCode"));
    const name = normalizeName(url.searchParams.get("name"), mode === "create" ? "玩家 A" : "玩家 B");
    const room = await this.loadRoom(code);
    const livePlayers = this.livePlayers();

    if (!room.created && mode !== "create") {
      return this.rejectWebSocket("找不到這個房間。");
    }

    const player = this.nextAvailablePlayer(livePlayers);
    if (player === null) {
      return this.rejectWebSocket("房間已滿。");
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const sessionId = crypto.randomUUID();

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ sessionId, name, player });

    room.created = true;
    if (!room.hostSessionId || livePlayers.length === 0) {
      room.hostSessionId = sessionId;
    }
    await this.saveRoom(room);

    sendEvent(server, "online:joined", { roomCode: room.code, player });
    await this.broadcastRoomState(room);

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string") return;

    let incoming;
    try {
      incoming = JSON.parse(message);
    } catch {
      sendEvent(ws, "online:error", "收到無法讀取的線上對戰訊息。");
      return;
    }

    if (!incoming || typeof incoming !== "object" || typeof incoming.event !== "string") return;

    const player = socketAttachment(ws);
    if (!player) {
      sendEvent(ws, "online:error", "你不在這個房間內。");
      return;
    }

    const room = await this.loadRoom();

    switch (incoming.event) {
      case "online:swap-first-player":
        await this.swapFirstPlayer(ws, room, player);
        break;
      case "online:restart-game":
        await this.restartGame(room);
        break;
      case "online:drop-disc":
        await this.dropDisc(ws, room, player, incoming.payload);
        break;
      case "online:request-undo":
        await this.requestUndo(ws, room, player);
        break;
      case "online:respond-undo":
        await this.respondUndo(ws, room, player, incoming.payload);
        break;
      case "online:surrender":
        await this.surrender(room, player);
        break;
      case "online:leave-room":
        ws.close(1000, "player left room");
        break;
      default:
        sendEvent(ws, "online:error", "未知的線上對戰操作。");
    }
  }

  async webSocketClose(ws) {
    const leavingPlayer = socketAttachment(ws);
    const room = await this.loadRoom();
    const remainingPlayers = this.livePlayers().filter((player) => player.sessionId !== leavingPlayer?.sessionId);

    if (remainingPlayers.length === 0) {
      await this.saveRoom(defaultRoomData(room.code));
      return;
    }

    if (leavingPlayer) {
      room.hostSessionId = remainingPlayers.some((player) => player.sessionId === room.hostSessionId)
        ? room.hostSessionId
        : remainingPlayers[0].sessionId;

      if (room.pendingUndo?.requestedBySessionId === leavingPlayer.sessionId) {
        room.pendingUndo = null;
      }

      room.pendingUndo = null;
      room.game = createInitialGameState(room.startingPlayer);

      await this.saveRoom(room);

      for (const socket of this.openSockets()) {
        sendEvent(socket, "online:peer-left", { name: leavingPlayer.name });
      }
    }

    await this.broadcastRoomState(room);
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }

  async swapFirstPlayer(ws, room, player) {
    if (room.hostSessionId !== player.sessionId) {
      sendEvent(ws, "online:error", "只有房主可以交換先手。");
      return;
    }

    if (this.livePlayers().length < 2) {
      sendEvent(ws, "online:error", "等待第二位玩家加入後才可交換先手。");
      return;
    }

    if (room.game.status !== "playing" || room.game.history.length > 0) {
      sendEvent(ws, "online:error", "本局已經開始。");
      return;
    }

    room.startingPlayer = getOpponent(room.startingPlayer);
    room.game = createInitialGameState(room.startingPlayer);
    room.pendingUndo = null;
    await this.saveAndBroadcast(room);
  }

  async restartGame(room) {
    room.game = createInitialGameState(room.startingPlayer);
    room.pendingUndo = null;
    await this.saveAndBroadcast(room);
  }

  async dropDisc(ws, room, player, payload) {
    if (this.livePlayers().length < 2) {
      sendEvent(ws, "online:error", "等待第二位玩家加入。");
      return;
    }

    if (room.game.status !== "playing") {
      sendEvent(ws, "online:error", "本局已結束。");
      return;
    }

    if (room.game.currentPlayer !== player.player) {
      sendEvent(ws, "online:error", "還未輪到你。");
      return;
    }

    const column = payload?.column;
    if (!Number.isInteger(column) || getAvailableRow(room.game.board, column) === -1) {
      sendEvent(ws, "online:error", "這一欄不可落子。");
      return;
    }

    room.game = applyMove(room.game, column);
    room.pendingUndo = null;
    await this.saveAndBroadcast(room);
  }

  async requestUndo(ws, room, player) {
    if (this.livePlayers().length < 2) {
      sendEvent(ws, "online:error", "等待第二位玩家加入。");
      return;
    }

    if (room.game.status !== "playing") {
      sendEvent(ws, "online:error", "本局已結束。");
      return;
    }

    if (room.game.history.length === 0) {
      sendEvent(ws, "online:error", "目前沒有棋步可以悔棋。");
      return;
    }

    if (room.pendingUndo) {
      sendEvent(ws, "online:error", "已經有悔棋請求等待回覆。");
      return;
    }

    room.pendingUndo = {
      requestedBySessionId: player.sessionId,
      requesterPlayer: player.player,
    };
    await this.saveAndBroadcast(room);
  }

  async respondUndo(ws, room, player, payload) {
    if (!room.pendingUndo) {
      sendEvent(ws, "online:error", "目前沒有悔棋請求。");
      return;
    }

    if (room.pendingUndo.requestedBySessionId === player.sessionId) {
      sendEvent(ws, "online:error", "需要由對方回覆悔棋請求。");
      return;
    }

    if (payload?.accepted === true) {
      room.game = undoGameMove(room.game);
    }

    room.pendingUndo = null;
    await this.saveAndBroadcast(room);
  }

  async surrender(room, player) {
    if (room.game.status !== "playing") {
      sendEvent(this.findSocket(player.sessionId), "online:error", "本局已結束。");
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
    await this.saveAndBroadcast(room);
  }

  roomState(room) {
    const players = this.livePlayers().sort((a, b) => a.player - b.player);
    const host = players.find((player) => player.sessionId === room.hostSessionId) ?? players[0] ?? null;
    const undoRequester = room.pendingUndo
      ? players.find((player) => player.sessionId === room.pendingUndo.requestedBySessionId)
      : null;

    return {
      roomCode: room.code,
      players: players.map(({ name, player }) => ({ name, player })),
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

  async saveAndBroadcast(room) {
    await this.saveRoom(room);
    await this.broadcastRoomState(room);
  }

  async broadcastRoomState(room) {
    const state = this.roomState(room);
    for (const socket of this.openSockets()) {
      sendEvent(socket, "online:room-state", state);
    }
  }

  async loadRoom(code = "") {
    const stored = await this.ctx.storage.get(ROOM_STORAGE_KEY);
    return stored ?? defaultRoomData(code);
  }

  async saveRoom(room) {
    await this.ctx.storage.put(ROOM_STORAGE_KEY, room);
  }

  livePlayers() {
    return this.openSockets().map(socketAttachment).filter(Boolean);
  }

  openSockets() {
    return this.ctx.getWebSockets().filter((socket) => socket.readyState === WebSocket.OPEN);
  }

  findSocket(sessionId) {
    return this.openSockets().find((socket) => socketAttachment(socket)?.sessionId === sessionId);
  }

  nextAvailablePlayer(players) {
    if (!players.some((player) => player.player === PLAYER_A)) return PLAYER_A;
    if (!players.some((player) => player.player === PLAYER_B)) return PLAYER_B;
    return null;
  }

  rejectWebSocket(message) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    sendEvent(server, "online:error", message);
    server.close(1008, message);
    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return jsonResponse({ ok: true, runtime: "cloudflare-workers" });
    }

    if (url.pathname !== "/ws") {
      return jsonResponse({ error: "Not found" }, { status: 404 });
    }

    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket", { status: 426, headers: CORS_HEADERS });
    }

    const requestedCode = normalizeRoomCode(url.searchParams.get("roomCode"));
    const roomCode = requestedCode || generateRoomCode();
    const roomUrl = new URL(request.url);
    roomUrl.searchParams.set("roomCode", roomCode);
    roomUrl.searchParams.set("mode", requestedCode ? "join" : "create");

    const room = env.CONNECT4_ROOM.getByName(roomCode);
    return room.fetch(new Request(roomUrl, request));
  },
};
